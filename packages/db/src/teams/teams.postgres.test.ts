import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import {
	create_db,
	local_app_url,
	local_owner_url,
	type Db,
} from '../client.ts';
import {
	get_factory,
	insert_factory,
	insert_factory_thread,
	list_factory_threads,
} from '../factories.ts';
import { update_factory_teams, type TeamsEdit } from './edit.ts';

// Opt in against a disposable Postgres server, never the normal development DB.
// Each case creates and drops its own database on this port.
const integration =
	process.env.WERKER_CONNECTIONS_PG_TEST === '1' ? test : test.skip;

const port = process.env.WERKER_PG_TEST_PORT || '55440';

const schema = readFileSync(
	new URL('../../sql/001_schema.sql', import.meta.url),
	'utf8',
);

const teams_marker = '-- Teams inside a factory';

function database_url(url: string, database: string) {
	const parsed = new URL(url);
	parsed.pathname = `/${database}`;

	return parsed.href;
}

/** A fresh database for one case, dropped afterwards. */
async function with_database(
	run: (owner: pg.Pool, db: Db) => Promise<void>,
) {
	const name = `factory_teams_${randomUUID().replaceAll('-', '')}`;

	const server = new pg.Pool({
		connectionString: database_url(local_owner_url(port), 'postgres'),
	});

	await server.query(`CREATE DATABASE "${name}"`);

	const owner = new pg.Pool({
		connectionString: database_url(local_owner_url(port), name),
	});

	const db = create_db(database_url(local_app_url(port), name));

	try {
		await run(owner, db);
	} finally {
		await db.close();
		await owner.end();
		await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
		await server.end();
	}
}

const member = (name: string, role: 'lead' | 'member') => ({
	agent: { name, instructions: `Be ${name}.` },
	role,
	responsibilities: `${name}'s work.`,
	model_id: 'small',
});

integration(
	'the teams migration gives every factory one team and every non-lead member a team',
	() =>
		with_database(async (owner) => {
			const at = schema.indexOf(teams_marker);

			expect(at).toBeGreaterThan(0);
			await owner.query(schema.slice(0, at));

			const tenant = randomUUID();

			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[tenant],
			);

			// Two factories and a starter as they were saved before teams.
			for (const factory of ['Docs', 'Shop'])
				await owner.query(
					`WITH f AS (
					   INSERT INTO factories (tenant_id, name) VALUES ($1, $2) RETURNING id),
					 a AS (
					   INSERT INTO agents (tenant_id, name, instructions, task)
					   SELECT $1, n, 'Do it.', '' FROM unnest(ARRAY['Lead', 'One', 'Two']) n
					   RETURNING id, name),
					 m AS (
					   INSERT INTO factory_members (tenant_id, factory_id, agent_id, role, responsibilities, model_id)
					   SELECT $1, f.id, a.id, CASE WHEN a.name = 'Lead' THEN 'lead' ELSE 'member' END, 'It.', 'small'
					   FROM f, a)
					 INSERT INTO factory_threads (tenant_id, factory_id, subject)
					 SELECT $1, id, 'Room' FROM f`,
					[tenant, factory],
				);

			await owner.query(
				`INSERT INTO factory_starters (tenant_id, name, members)
				 VALUES ($1, 'Kit', '[{"role": "lead", "name": "L"}, {"role": "member", "name": "M"}]')`,
				[tenant],
			);

			await owner.query(schema.slice(at));

			const { rows: teams } = await owner.query<{ n: number }>(
				`SELECT count(t.id)::int AS n FROM factories f
				 LEFT JOIN factory_teams t ON t.factory_id = f.id GROUP BY f.id`,
			);

			expect(teams.map((row) => row.n)).toEqual([1, 1]);

			const { rows: members } = await owner.query<{
				role: string;
				in_own_team: boolean | null;
			}>(
				`SELECT m.role, t.factory_id = m.factory_id AS in_own_team
				 FROM factory_members m LEFT JOIN factory_teams t ON t.id = m.team_id
				 ORDER BY m.role`,
			);

			expect(members).toEqual([
				{ role: 'lead', in_own_team: null },
				{ role: 'lead', in_own_team: null },
				...Array.from({ length: 4 }, () => ({
					role: 'member',
					in_own_team: true,
				})),
			]);

			const { rows: rooms } = await owner.query(
				'SELECT 1 FROM factory_threads WHERE team_id IS NULL',
			);

			expect(rooms).toEqual([]);

			const { rows: starters } = await owner.query(
				'SELECT teams, members FROM factory_starters WHERE NOT is_default',
			);

			expect(starters).toEqual([
				{
					teams: [{ name: 'Team', purpose: '' }],
					members: [
						{ role: 'lead', name: 'L' },
						{ role: 'member', name: 'M', team: 'Team' },
					],
				},
			]);
		}),
	60_000,
);

integration(
	'teams are created, renamed, swapped and removed in one edit each, with a version',
	() =>
		with_database(async (owner, db) => {
			await owner.query(schema);

			const tenant = randomUUID();

			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[tenant],
			);

			const factory_id = await insert_factory(db, tenant, {
				name: 'Shop',
				description: '',
				members: [
					member('Head', 'lead'),
					member('Bob', 'member'),
					member('Wes', 'member'),
				],
			});

			const before = (await get_factory(db, tenant, factory_id))!;

			const agent = (name: string) =>
				before.members.find((each) => each.name === name)!.agent_id;

			const [head, bob, wes] = ['Head', 'Bob', 'Wes'].map(agent);
			const first = before.teams[0]!.id;

			// Two teams: Backend (Bob leads, Wes) and a new Frontend with a
			// new lead, Fay.
			const split: TeamsEdit = {
				teams: [
					{ id: first, name: 'Backend', purpose: 'APIs.' },
					{ id: null, name: 'Frontend', purpose: 'Pages.' },
				],
				members: [
					{ agent_id: head!, role: 'lead', team: null },
					{ agent_id: bob!, role: 'team_lead', team: 0 },
					{ agent_id: wes!, role: 'member', team: 0 },
					{
						agent_id: null,
						role: 'team_lead',
						team: 1,
						agent: { name: 'Fay', instructions: 'Lead pages.' },
						responsibilities: 'Pages.',
						model_id: 'small',
						allowed_tools: ['shell'],
					},
				],
			};

			expect(
				await update_factory_teams(db, tenant, factory_id, split, {
					source: 'user',
					reason: 'Split in two',
				}),
			).toBe(true);

			const two = (await get_factory(db, tenant, factory_id))!;
			const second = two.teams[1]!.id;

			expect(two.teams).toMatchObject([
				{ id: first, name: 'Backend', purpose: 'APIs.', position: 0 },
				{ name: 'Frontend', purpose: 'Pages.', position: 1 },
			]);
			// Members by team, each team's lead first.
			expect(
				two.members.map(({ name, role, team_id }) => [
					name,
					role,
					team_id,
				]),
			).toEqual([
				['Head', 'lead', null],
				['Bob', 'team_lead', first],
				['Wes', 'member', first],
				['Fay', 'team_lead', second],
			]);

			const room = await insert_factory_thread(
				db,
				tenant,
				factory_id,
				'Pages',
				second,
			);

			// Swap the names and Backend's lead in one edit: no transient
			// clash of names or of leads.
			const fay = two.members.find(
				(each) => each.name === 'Fay',
			)!.agent_id;

			expect(
				await update_factory_teams(db, tenant, factory_id, {
					teams: [
						{ id: first, name: 'Frontend', purpose: '' },
						{ id: second, name: 'Backend', purpose: '' },
					],
					members: [
						{ agent_id: head!, role: 'lead', team: null },
						{ agent_id: bob!, role: 'member', team: 0 },
						{ agent_id: wes!, role: 'team_lead', team: 0 },
						{ agent_id: fay, role: 'team_lead', team: 1 },
					],
				}),
			).toBe(true);
			expect(
				(await get_factory(db, tenant, factory_id))!.teams.map(
					(team) => team.name,
				),
			).toEqual(['Frontend', 'Backend']);

			// Leaving a member out is refused and changes nothing.
			await expect(
				update_factory_teams(db, tenant, factory_id, {
					teams: [{ id: first, name: 'Team', purpose: '' }],
					members: [
						{ agent_id: head!, role: 'lead', team: null },
						{ agent_id: bob!, role: 'member', team: 0 },
					],
				}),
			).rejects.toThrow('changed while you edited');

			// Back to one team: the second's room becomes the leads'.
			expect(
				await update_factory_teams(db, tenant, factory_id, {
					teams: [{ id: first, name: 'Team', purpose: '' }],
					members: [
						{ agent_id: head!, role: 'lead', team: null },
						{ agent_id: bob!, role: 'member', team: 0 },
						{ agent_id: wes!, role: 'member', team: 0 },
						{ agent_id: fay, role: 'member', team: 0 },
					],
				}),
			).toBe(true);

			const one = (await get_factory(db, tenant, factory_id))!;

			expect(one.teams).toMatchObject([{ id: first, name: 'Team' }]);
			expect(
				one.members.every((each) => each.role !== 'team_lead'),
			).toBe(true);
			expect(
				(await list_factory_threads(db, tenant, factory_id)).find(
					(thread) => thread.id === room,
				)?.team_id,
			).toBeNull();

			// Each edit is a version whose snapshot has the teams.
			const { rows } = await owner.query<{
				version: number;
				reason: string | null;
				snapshot: {
					teams: { name: string }[];
					members: { name: string; team?: string }[];
				};
			}>(
				`SELECT version, reason, snapshot FROM definition_versions
				 WHERE entity_type = 'factory' AND entity_id = $1 ORDER BY version`,
				[factory_id],
			);

			expect(rows.map((row) => row.version)).toEqual([1, 2, 3, 4]);
			expect(rows[1]?.reason).toBe('Split in two');
			expect(
				rows[1]?.snapshot.teams.map((team) => team.name),
			).toEqual(['Backend', 'Frontend']);
			expect(
				rows[1]?.snapshot.members.map(({ name, team }) => [
					name,
					team,
				]),
			).toEqual([
				['Head', undefined],
				['Bob', 'Backend'],
				['Wes', 'Backend'],
				['Fay', 'Frontend'],
			]);
		}),
	60_000,
);
