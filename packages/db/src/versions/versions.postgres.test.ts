import type {
	ChangeAuthor,
	DefinitionVersion,
	FactorySnapshot,
	VersionedEntity,
} from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import { insert_agent, update_agent } from '../agents.ts';
import {
	create_db,
	local_app_url,
	local_owner_url,
	type Db,
} from '../client.ts';
import {
	insert_factory,
	rename_factory,
	update_factory_member,
	update_factory_settings,
} from '../factories.ts';
import { save_generated_workflow } from '../generated-workflow.ts';
import { update_factory_teams } from '../teams/edit.ts';
import {
	get_workflow,
	insert_workflow,
	replace_workflow,
	workflow_snapshot,
} from '../workflows.ts';
import {
	get_definition_version,
	list_definition_versions,
} from './reads.ts';
import { restore_agent, restore_factory } from './restore.ts';

// Opt in against a disposable Postgres server, never the normal development DB.
// Each case creates and drops its own database on this dedicated port.
const integration =
	process.env.WERKER_CONNECTIONS_PG_TEST === '1' ? test : test.skip;

const port = process.env.WERKER_PG_TEST_PORT || '55440';

const schema = readFileSync(
	new URL('../../sql/001_schema.sql', import.meta.url),
	'utf8',
);

function database_url(url: string, database: string) {
	const parsed = new URL(url);
	parsed.pathname = `/${database}`;

	return parsed.href;
}

type Fixture = {
	db: Db;
	owner: pg.Pool;
	tenant: string;
	other: string;
	/** A definition's versions, oldest first. */
	versions: (entity: VersionedEntity) => Promise<DefinitionVersion[]>;
};

/** Runs a case against a new database with two tenants, then drops it. */
async function with_database(
	work: (fixture: Fixture) => Promise<void>,
) {
	const name = `versions_${randomUUID().replaceAll('-', '')}`;

	const server = new pg.Pool({
		connectionString: database_url(local_owner_url(port), 'postgres'),
	});

	await server.query(`CREATE DATABASE "${name}"`);

	const owner = new pg.Pool({
		connectionString: database_url(local_owner_url(port), name),
	});

	const db = create_db(database_url(local_app_url(port), name));

	try {
		await owner.query(schema);

		const tenant = randomUUID();
		const other = randomUUID();
		await owner.query(
			`INSERT INTO auth.organization (id, name, slug, "createdAt")
			 VALUES ($1::uuid, 'One', $1::text, now()), ($2::uuid, 'Two', $2::text, now())`,
			[tenant, other],
		);
		await work({
			db,
			owner,
			tenant,
			other,
			versions: async (entity) =>
				(
					await list_definition_versions(db, tenant, entity)
				).versions.toReversed(),
		});
	} finally {
		await db.close();
		await owner.end();
		await server.query(
			`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
		);
		await server.end();
	}
}

const user = randomUUID();

const ada: ChangeAuthor = {
	source: 'user',
	actor_user_id: user,
	actor_label: 'ada@example.com',
};

integration(
	'agents and workflows get a version with each change, per tenant and append-only',
	() =>
		with_database(async ({ db, owner, tenant, other, versions }) => {
			const agent = await insert_agent(
				db,
				tenant,
				{ name: 'Researcher', instructions: 'Find sources.' },
				ada,
			);

			const entity = { type: 'agent', id: agent.id } as const;

			// Saving the same values again is not a version.
			expect(
				await update_agent(db, tenant, agent.id, {
					name: 'Researcher',
					instructions: 'Find sources.',
				}),
			).toBe(true);
			expect(await versions(entity)).toHaveLength(1);

			await update_agent(
				db,
				tenant,
				agent.id,
				{
					name: 'Analyst',
					instructions: 'Find sources.',
					task: 'Dig',
				},
				{ ...ada, reason: 'Renamed' },
			);

			expect(await versions(entity)).toMatchObject([
				{
					version: 1,
					source: 'user',
					actor_user_id: user,
					actor_label: 'ada@example.com',
					reason: null,
					snapshot: {
						name: 'Researcher',
						instructions: 'Find sources.',
						task: 'Find sources.',
						member: null,
					},
				},
				{
					version: 2,
					reason: 'Renamed',
					snapshot: { name: 'Analyst', task: 'Dig' },
				},
			]);

			// Another tenant sees none of it.
			expect(
				(await list_definition_versions(db, other, entity)).versions,
			).toEqual([]);
			expect(
				await get_definition_version(db, other, entity, 1),
			).toBeUndefined();

			// The app role can add versions, never change or delete them.
			await expect(
				db.with_tenant(tenant, (client) =>
					client.query("UPDATE definition_versions SET reason = 'x'"),
				),
			).rejects.toThrow(/permission denied/);
			await expect(
				db.with_tenant(tenant, (client) =>
					client.query('DELETE FROM definition_versions'),
				),
			).rejects.toThrow(/permission denied/);

			const workflow_id = await insert_workflow(
				db,
				tenant,
				{ name: 'Report', description: '' },
				ada,
			);

			const workflow = { type: 'workflow', id: workflow_id } as const;
			const step = { name: 'Research', instructions: 'Research it.' };

			// A step naming an agent the tenant lacks rolls back: no version.
			expect(
				await replace_workflow(db, tenant, workflow_id, {
					name: 'Report',
					description: '',
					steps: [{ ...step, agent_id: randomUUID() }],
				}),
			).toEqual({ status: 'unknown_agents', steps: [0] });
			expect(await versions(workflow)).toHaveLength(1);

			await replace_workflow(db, tenant, workflow_id, {
				name: 'Report',
				description: '',
				steps: [{ ...step, agent_id: agent.id }],
			});

			const saved = await list_definition_versions(
				db,
				tenant,
				workflow,
			);

			// A change nobody is named for is Werker's own.
			expect(saved.versions).toMatchObject([
				{
					version: 2,
					source: 'system',
					actor_label: null,
					snapshot: { steps: [{ ...step, agent_id: agent.id }] },
				},
				{ version: 1, snapshot: { name: 'Report', steps: [] } },
			]);
			expect(saved.agent_names).toEqual({ [agent.id]: 'Analyst' });

			// A decide question is saved with the step, read back, given
			// to runs, and kept in the version; none is left out.
			const decide = {
				question: 'Did it find anything?',
				if_true: 'It lists a finding.',
				if_false: 'It says there is nothing.',
				on_yes: 'go_on',
				on_no: 'stop',
			} as const;

			await replace_workflow(db, tenant, workflow_id, {
				name: 'Report',
				description: '',
				steps: [
					{ ...step, agent_id: agent.id, decide },
					{
						name: 'Write',
						instructions: 'Write.',
						agent_id: agent.id,
					},
				],
			});
			expect(
				(await get_workflow(db, tenant, workflow_id))?.steps.map(
					(each) => each.decide,
				),
			).toEqual([decide, null]);
			expect(
				(await workflow_snapshot(db, tenant, workflow_id))?.snapshot
					.steps,
			).toMatchObject([{ decide }, { name: 'Write' }]);
			expect(
				(await workflow_snapshot(db, tenant, workflow_id))?.snapshot
					.steps[1],
			).not.toHaveProperty('decide');

			const decided = (await versions(workflow)).at(-1)?.snapshot;

			expect(decided).toMatchObject({
				steps: [{ decide }, { name: 'Write' }],
			});
			expect(
				decided && 'steps' in decided ? decided.steps[1] : null,
			).not.toHaveProperty('decide');

			// An agent saved without a version gets one before its first change.
			const { rows } = await owner.query<{ id: string }>(
				`INSERT INTO agents (tenant_id, name, instructions)
				 VALUES ($1, 'Old', 'As it was.') RETURNING id`,
				[tenant],
			);

			await update_agent(db, tenant, rows[0]!.id, {
				name: 'Old',
				instructions: 'As it is now.',
			});

			expect(
				await versions({ type: 'agent', id: rows[0]!.id }),
			).toMatchObject([
				{ version: 1, snapshot: { instructions: 'As it was.' } },
				{ version: 2, snapshot: { instructions: 'As it is now.' } },
			]);
		}),
);

integration(
	'a factory and its members are versioned together and restored, unless the team is working',
	() =>
		with_database(async ({ db, owner, tenant, versions }) => {
			const factory_id = await insert_factory(
				db,
				tenant,
				{
					name: 'Docs team',
					description: 'Writes docs',
					members: [
						{
							agent: { name: 'Lead', instructions: 'Coordinate.' },
							role: 'lead',
							responsibilities: 'Coordinate.',
							model_id: 'a/one',
						},
						{
							agent: { name: 'Writer', instructions: 'Write.' },
							role: 'member',
							responsibilities: 'Write.',
							model_id: 'a/one',
							allowed_tools: ['shell'],
						},
					],
				},
				ada,
			);

			const factory = { type: 'factory', id: factory_id } as const;

			const { rows: members } = await owner.query<{
				id: string;
				agent_id: string;
			}>(
				`SELECT id, agent_id FROM factory_members
				 WHERE factory_id = $1 AND role = 'member'`,
				[factory_id],
			);

			const writer = members[0]!;
			const agent = { type: 'agent', id: writer.agent_id } as const;

			// Creation is version 1 of the factory and of each member's agent.
			expect(await versions(factory)).toMatchObject([
				{
					version: 1,
					source: 'user',
					snapshot: {
						name: 'Docs team',
						listen: true,
						members: [{ name: 'Lead' }, { name: 'Writer' }],
					},
				},
			]);
			expect(await versions(agent)).toMatchObject([
				{
					version: 1,
					snapshot: {
						name: 'Writer',
						member: {
							factory_id,
							role: 'member',
							model_id: 'a/one',
							allowed_tools: ['shell'],
						},
					},
				},
			]);

			await update_factory_member(
				db,
				tenant,
				factory_id,
				writer.id,
				{
					responsibilities: 'Write and review.',
					model_id: 'a/two',
					allowed_tools: [],
					agent: { name: 'Editor', instructions: 'Edit.' },
				},
				ada,
			);
			await update_factory_settings(db, tenant, factory_id, {
				conversation_prompt: 'Be brief.',
				turn_limit: 5,
				listen: false,
			});

			expect(await versions(agent)).toHaveLength(2);
			expect(await versions(factory)).toMatchObject([
				{ version: 1 },
				{
					version: 2,
					snapshot: { members: [{}, { name: 'Editor' }] },
				},
				{ version: 3, snapshot: { turn_limit: 5, listen: false } },
			]);

			// A queued turn of the team: its members cannot be set back.
			const one = async (sql: string, values: unknown[]) =>
				(await owner.query<{ id: string }>(sql, values)).rows[0]!.id;

			const connection = await one(
				"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'test') RETURNING id",
				[tenant],
			);

			const thread = await one(
				"INSERT INTO factory_threads (tenant_id, factory_id, subject) VALUES ($1, $2, 'Plan') RETURNING id",
				[tenant, factory_id],
			);

			const message = await one(
				`INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, content)
				 VALUES ($1, $2, $3, 'user', 'Start') RETURNING id`,
				[tenant, factory_id, thread],
			);

			const run = await one(
				`INSERT INTO runs (tenant_id, connection_id, model_id, instructions, agent_id)
				 VALUES ($1, $2, 'a/two', 'Start', $3) RETURNING id`,
				[tenant, connection, writer.agent_id],
			);

			await owner.query(
				`INSERT INTO factory_turns (run_id, tenant_id, factory_id, thread_id, agent_id, message_id, wave_id)
				 VALUES ($1, $2, $3, $4, $5, $6, $6)`,
				[run, tenant, factory_id, thread, writer.agent_id, message],
			);

			const first = (await versions(agent))[0]!;
			const original = (await versions(factory))[0]!;
			const restoring = { ...ada, reason: 'Restored version 1' };

			if (
				!('task' in first.snapshot) ||
				!('listen' in original.snapshot) ||
				'customised' in original.snapshot
			)
				throw new Error('Expected an agent and a factory snapshot.');

			// SAFETY: `original` is a version of the factory entity, so its
			// snapshot is a factory's.
			const team = original.snapshot as FactorySnapshot;

			await expect(
				restore_agent(
					db,
					tenant,
					writer.agent_id,
					first.snapshot,
					restoring,
					'Member Writer restored to its version 1',
				),
			).rejects.toThrow('This team has work in progress.');
			await expect(
				restore_factory(
					db,
					tenant,
					factory_id,
					team,
					restoring,
					'Team Docs team restored to its version 1',
				),
			).rejects.toThrow('This team has work in progress.');
			expect(await versions(agent)).toHaveLength(2);

			await owner.query(
				"UPDATE runs SET status = 'done' WHERE id = $1",
				[run],
			);

			// The agent goes back with its place in the factory.
			expect(
				await restore_agent(
					db,
					tenant,
					writer.agent_id,
					first.snapshot,
					restoring,
					'Member Writer restored to its version 1',
				),
			).toEqual({ version: 3, name: 'Writer' });
			expect((await versions(agent)).at(-1)).toMatchObject({
				version: 3,
				reason: 'Restored version 1',
				actor_label: 'ada@example.com',
				snapshot: first.snapshot,
			});
			// The factory holds its members, so it has a version of that too.
			expect((await versions(factory)).at(-1)).toMatchObject({
				version: 4,
				snapshot: {
					turn_limit: 5,
					members: [{}, { name: 'Writer', model_id: 'a/one' }],
				},
			});

			// The factory goes back with its settings.
			expect(
				await restore_factory(
					db,
					tenant,
					factory_id,
					team,
					restoring,
					'Team Docs team restored to its version 1',
				),
			).toEqual({ version: 5, name: 'Docs team' });
			expect((await versions(factory)).at(-1)?.snapshot).toEqual(
				original.snapshot,
			);

			// Restoring what is already there is not a version.
			expect(
				await restore_factory(
					db,
					tenant,
					factory_id,
					team,
					restoring,
					'Team Docs team restored to its version 1',
				),
			).toEqual({ version: null, name: 'Docs team' });
			expect(
				await restore_agent(
					db,
					tenant,
					randomUUID(),
					first.snapshot,
					restoring,
					'Member Writer restored to its version 1',
				),
			).toBeUndefined();
		}),
);

integration(
	'what the generator saves is version 1, by the generator',
	() =>
		with_database(async ({ db, owner, tenant, versions }) => {
			const { rows: connections } = await owner.query<{ id: string }>(
				"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'test') RETURNING id",
				[tenant],
			);

			const { rows: runs } = await owner.query<{ id: string }>(
				`INSERT INTO runs (tenant_id, connection_id, model_id, instructions, status)
				 VALUES ($1, $2, 'a/one', 'Write a report', 'running') RETURNING id`,
				[tenant, connections[0]!.id],
			);

			const run_id = runs[0]!.id;

			await save_generated_workflow(db, tenant, run_id, {
				kind: 'workflow',
				name: 'Report',
				agents: [
					{ name: 'Researcher', instructions: 'Find sources.' },
					{ name: 'Writer', instructions: 'Write clearly.' },
				],
				steps: [
					{
						name: 'Research',
						agent: 'Researcher',
						instructions: 'Research it.',
					},
					{
						name: 'Write',
						agent: 'Writer',
						instructions: 'Write it.',
					},
				],
			});

			const { rows: saved } = await owner.query<{
				workflow_id: string;
			}>('SELECT workflow_id FROM runs WHERE id = $1', [run_id]);

			const { rows: agents } = await owner.query<{ id: string }>(
				'SELECT id FROM agents WHERE source_run_id = $1 ORDER BY name',
				[run_id],
			);

			const by_generator = {
				version: 1,
				source: 'agent',
				actor_label: 'generator',
				reason: `Created from run ${run_id.slice(0, 8)}`,
			};

			expect(
				await versions({
					type: 'workflow',
					id: saved[0]!.workflow_id,
				}),
			).toMatchObject([
				{
					...by_generator,
					snapshot: {
						name: 'Report',
						steps: [{ name: 'Research' }, { name: 'Write' }],
					},
				},
			]);
			expect(agents).toHaveLength(2);
			expect(
				await versions({ type: 'agent', id: agents[0]!.id }),
			).toMatchObject([
				{
					...by_generator,
					snapshot: { name: 'Researcher', task: 'Research it.' },
				},
			]);
		}),
);

integration(
	'renaming a factory records a version, only in its own tenant',
	() =>
		with_database(async ({ db, other, tenant, versions }) => {
			const factory_id = await insert_factory(
				db,
				tenant,
				{
					name: 'Docs team',
					description: 'Writes docs',
					members: [
						{
							agent: { name: 'Lead', instructions: 'Coordinate.' },
							role: 'lead',
							responsibilities: 'Coordinate.',
							model_id: 'a/one',
						},
					],
				},
				ada,
			);

			const input = { name: 'Guides', description: 'Writes guides' };

			expect(
				await rename_factory(db, other, factory_id, input, ada),
			).toBe(false);
			expect(
				await rename_factory(db, tenant, factory_id, input, {
					...ada,
					reason: 'Renamed',
				}),
			).toBe(true);
			expect(
				await versions({ type: 'factory', id: factory_id }),
			).toMatchObject([
				{ version: 1, snapshot: { name: 'Docs team' } },
				{
					version: 2,
					reason: 'Renamed',
					actor_label: 'ada@example.com',
					snapshot: { name: 'Guides', description: 'Writes guides' },
				},
			]);
		}),
);

integration(
	'restoring a factory brings back its teams, roles and members',
	() =>
		with_database(async ({ db, owner, tenant, versions }) => {
			const member = (
				name: string,
				role: 'lead' | 'team_lead' | 'member',
				team?: number,
			) => ({
				agent: { name, instructions: `Be ${name}.` },
				role,
				team: team ?? 0,
				responsibilities: name,
				model_id: 'a/one',
			});

			const factory_id = await insert_factory(
				db,
				tenant,
				{
					name: 'Shop',
					description: 'Builds a shop',
					teams: [
						{ name: 'Frontend', purpose: 'The page' },
						{ name: 'Backend', purpose: 'The API' },
					],
					members: [
						member('Head', 'lead'),
						member('Fay', 'team_lead', 0),
						member('Fred', 'member', 0),
						member('Bea', 'team_lead', 1),
						member('Bob', 'member', 1),
					],
				},
				ada,
			);

			const factory = { type: 'factory', id: factory_id } as const;

			const team_of = async () =>
				(
					await owner.query<{
						name: string;
						role: string;
						team: string | null;
					}>(
						`SELECT a.name, m.role, t.name AS team
						 FROM factory_members m JOIN agents a ON a.id = m.agent_id
						 LEFT JOIN factory_teams t ON t.id = m.team_id
						 WHERE m.factory_id = $1 AND m.removed_at IS NULL ORDER BY a.name`,
						[factory_id],
					)
				).rows;

			const before = await team_of();
			const v1 = (await versions(factory))[0]!;

			const { rows } = await owner.query<{
				agent_id: string;
				name: string;
			}>(
				`SELECT m.agent_id, a.name FROM factory_members m
				 JOIN agents a ON a.id = m.agent_id WHERE m.factory_id = $1`,
				[factory_id],
			);

			const id = (name: string) =>
				rows.find((row) => row.name === name)!.agent_id;

			const { rows: teams } = await owner.query<{
				id: string;
				name: string;
			}>(
				'SELECT id, name FROM factory_teams WHERE factory_id = $1 ORDER BY position',
				[factory_id],
			);

			// One team now: Backend gone, Bob removed, Bea a member, a newcomer added.
			await update_factory_teams(
				db,
				tenant,
				factory_id,
				{
					teams: [
						{
							id: teams[0]!.id,
							name: 'Everyone',
							purpose: 'All of it',
						},
					],
					members: [
						{ agent_id: id('Head'), role: 'lead', team: null },
						{ agent_id: id('Fay'), role: 'member', team: 0 },
						{ agent_id: id('Fred'), role: 'member', team: 0 },
						{ agent_id: id('Bea'), role: 'member', team: 0 },
						{
							agent_id: null,
							role: 'member',
							team: 0,
							agent: { name: 'Newcomer', instructions: 'Help.' },
							responsibilities: 'Help',
							model_id: 'a/one',
							allowed_tools: [],
						},
					],
					removed: [id('Bob')],
				},
				ada,
			);

			expect(await team_of()).not.toEqual(before);

			// SAFETY: a factory's versions hold factory snapshots.
			const snapshot = v1.snapshot as FactorySnapshot;

			await restore_factory(
				db,
				tenant,
				factory_id,
				snapshot,
				{ ...ada, reason: 'Restored to its version 1' },
				'Team Shop restored to its version 1',
			);

			// The teams, roles and members are back; Bob as a new agent.
			expect(await team_of()).toEqual(before);

			const { rows: bob } = await owner.query<{ agent_id: string }>(
				`SELECT m.agent_id FROM factory_members m JOIN agents a ON a.id = m.agent_id
				 WHERE m.factory_id = $1 AND a.name = 'Bob' AND m.removed_at IS NULL`,
				[factory_id],
			);

			expect(bob[0]?.agent_id).not.toBe(id('Bob'));
		}),
);
