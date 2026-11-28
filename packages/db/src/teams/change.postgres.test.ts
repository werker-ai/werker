import type { FactoryTeamPlan } from '@werkerai/domain';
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
	list_factory_messages,
} from '../factories.ts';
import { delete_factory } from '../factory-delete.ts';
import { enqueue_factory_message } from '../factory-rooms.ts';
import {
	get_latest_change,
	queue_change,
} from '../starters/changes.ts';
import { save_starter_proposal } from '../starters/proposals.ts';
import { apply_factory_change } from './change.ts';
import { remove_factory_member } from './remove.ts';

// Opt in against a disposable Postgres server, never the normal development DB.
// Each case creates and drops its own database on this port.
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

type Place = {
	owner: pg.Pool;
	db: Db;
	tenant: string;
	connection: string;
};

/** A fresh database with one tenant and a connection, dropped afterwards. */
async function with_database(run: (place: Place) => Promise<void>) {
	const name = `factory_change_${randomUUID().replaceAll('-', '')}`;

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

		await owner.query(
			`INSERT INTO auth.organization (id, name, slug, "createdAt")
			 VALUES ($1::uuid, 'One', $1::text, now())`,
			[tenant],
		);

		const connection = (
			await owner.query<{ id: string }>(
				"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'test') RETURNING id",
				[tenant],
			)
		).rows[0]!.id;

		await run({ owner, db, tenant, connection });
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

/** A factory of a lead and the members named, in one team. */
const make_factory = ({ db, tenant }: Place, names: string[]) =>
	insert_factory(db, tenant, {
		name: 'Desk',
		description: 'Writes reports.',
		members: [
			member('Lead', 'lead'),
			...names.map((name) => member(name, 'member')),
		],
	});

/** Queues a change and has its run propose `plan`'s team, as a worker would. */
async function proposed(place: Place, factory_id: string) {
	const { owner, db, tenant, connection } = place;

	const queued = (await queue_change(
		db,
		tenant,
		{ kind: 'factory', id: factory_id },
		{
			request: 'Make it a writing desk with research.',
			model: { connection_id: connection, model_id: 'small' },
			offered_models: ['small'],
			offered_tools: [],
		},
	))!;

	await owner.query(
		`UPDATE runs SET status = 'running', attempts = 1,
		        lease_until = now() + interval '1 hour' WHERE id = $1`,
		[queued.run_id],
	);
	await save_starter_proposal(db, tenant, queued.run_id!, 1, {
		// What the diff shows; the plan is what is written.
		content: {
			teams: [],
			members: [],
			conversation_prompt: null,
			turn_limit: 9,
			listen: true,
		},
		summary: 'A writing desk with research.',
	});

	return queued;
}

/**
 * Rows of an ask across rooms, written as the owner: the lead's turn
 * `run_id` asks the writer in a new room, the writer replies, and the
 * lead's follow-up answers that reply in the first room. Their links
 * point both ways between the rooms.
 */
async function ask_across_rooms(
	{ owner, tenant, connection }: Place,
	factory_id: string,
	thread: string,
	run_id: string,
) {
	const one = async (sql: string, values: unknown[]) =>
		(await owner.query<{ id: string }>(sql, values)).rows[0]!.id;

	const [lead, writer] = (
		await owner.query<{ agent_id: string }>(
			"SELECT agent_id FROM factory_members WHERE factory_id = $1 ORDER BY role <> 'lead'",
			[factory_id],
		)
	).rows.map((row) => row.agent_id);

	const run = () =>
		one(
			"INSERT INTO runs (tenant_id, connection_id, model_id, instructions, status) VALUES ($1, $2, 'small', 'turn', 'done') RETURNING id",
			[tenant, connection],
		);

	const room = await one(
		"INSERT INTO factory_threads (tenant_id, factory_id, subject) VALUES ($1, $2, 'Side') RETURNING id",
		[tenant, factory_id],
	);

	const message = (thread_id: string, author: string, from: string) =>
		one(
			"INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, author_agent_id, content, run_id) VALUES ($1, $2, $3, 'agent', $4, 'Text', $5) RETURNING id",
			[tenant, factory_id, thread_id, author, from],
		);

	const asked = await message(room, lead!, run_id);
	const reply_run = await run();
	const followup = await run();

	const wave = (
		await owner.query<{ wave_id: string }>(
			'SELECT wave_id FROM factory_turns WHERE run_id = $1',
			[run_id],
		)
	).rows[0]!.wave_id;

	await owner.query(
		`INSERT INTO factory_asks (run_id, tenant_id, attempt, content, targets, message_id, followup_run_id)
		 VALUES ($1, $2, 1, 'Text', '[]', $3, $4)`,
		[run_id, tenant, asked, followup],
	);
	await owner.query(
		`INSERT INTO factory_turns (run_id, tenant_id, factory_id, thread_id, agent_id, message_id, parent_run_id, wave_id)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		[
			reply_run,
			tenant,
			factory_id,
			room,
			writer,
			asked,
			run_id,
			wave,
		],
	);

	const reply = await message(room, writer!, reply_run);

	await owner.query(
		`INSERT INTO factory_turns (run_id, tenant_id, factory_id, thread_id, agent_id, message_id, continues_run_id, wave_id)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		[followup, tenant, factory_id, thread, lead, reply, run_id, wave],
	);
}

const agent_of = (
	factory: Awaited<ReturnType<typeof get_factory>>,
	name: string,
) => factory!.members.find((item) => item.name === name)!.agent_id;

integration(
	'a proposal is applied to the factory’s rows, once, and refused once the factory changed',
	() =>
		with_database(async (place) => {
			const { owner, db, tenant } = place;

			const factory_id = await make_factory(place, [
				'Writer',
				'Analyst',
			]);

			const before = await get_factory(db, tenant, factory_id);

			// Asked, then the factory changes: the proposal is stale.
			const stale = await proposed(place, factory_id);

			await owner.query('UPDATE agents SET name = $2 WHERE id = $1', [
				agent_of(before, 'Writer'),
				'Writer 2',
			]);

			const plan: FactoryTeamPlan = {
				teams: [
					{
						id: before!.teams[0]!.id,
						name: 'Writing',
						purpose: 'Words.',
					},
					{ id: null, name: 'Research', purpose: 'Facts.' },
				],
				members: [
					{
						agent_id: agent_of(before, 'Lead'),
						role: 'lead',
						team: null,
						name: 'Chief',
						instructions: 'Lead the desk.',
						responsibilities: 'Leads.',
						model_id: 'small',
						allowed_tools: [],
						sandbox_image: null,
					},
					{
						agent_id: agent_of(before, 'Writer'),
						role: 'team_lead',
						team: 0,
						name: 'Copywriter',
						instructions: 'Write the copy.',
						responsibilities: 'Writes.',
						model_id: 'small',
						allowed_tools: [],
						sandbox_image: null,
					},
					{
						agent_id: null,
						role: 'team_lead',
						team: 1,
						name: 'Researcher',
						instructions: 'Find the facts.',
						responsibilities: 'Researches.',
						model_id: 'small',
						allowed_tools: [],
						sandbox_image: null,
					},
				],
				removed: [agent_of(before, 'Analyst')],
				conversation_prompt: null,
				turn_limit: 9,
				listen: true,
			};

			await expect(
				apply_factory_change(db, tenant, stale.change_id, plan),
			).rejects.toThrow(
				'The factory changed after this was proposed',
			);

			// Asked again: applied in one go.
			const fresh = await proposed(place, factory_id);

			expect(
				(
					await get_latest_change(db, tenant, {
						kind: 'factory',
						id: factory_id,
					})
				)?.status,
			).toBe('proposed');
			await expect(
				apply_factory_change(db, tenant, fresh.change_id, plan, {
					source: 'user',
					actor_label: 'person@example.com',
				}),
			).resolves.toEqual({ factory_id, factory_name: 'Desk' });

			const after = await get_factory(db, tenant, factory_id);

			expect(after?.teams.map((team) => team.name)).toEqual([
				'Writing',
				'Research',
			]);
			expect(
				after?.members.map((item) => [item.name, item.role]),
			).toEqual([
				['Chief', 'lead'],
				['Copywriter', 'team_lead'],
				['Researcher', 'team_lead'],
			]);
			expect(after?.former_members?.map((item) => item.name)).toEqual(
				['Analyst'],
			);
			expect(after?.turn_limit).toBe(9);

			const version = await owner.query<{
				reason: string;
				run_id: string;
				actor_label: string;
			}>(
				`SELECT reason, run_id, actor_label FROM definition_versions
				 WHERE entity_type = 'factory' AND entity_id = $1
				 ORDER BY version DESC LIMIT 1`,
				[factory_id],
			);

			expect(version.rows[0]).toEqual({
				reason: 'Make it a writing desk with research.',
				run_id: fresh.run_id,
				actor_label: 'person@example.com',
			});
			expect(
				(
					await get_latest_change(db, tenant, {
						kind: 'factory',
						id: factory_id,
					})
				)?.status,
			).toBe('applied');
			await expect(
				apply_factory_change(db, tenant, fresh.change_id, plan),
			).rejects.toThrow('There is no proposed change to apply.');
		}),
);

integration(
	'a member is removed only when it does not lead, its team is idle and stands without it',
	() =>
		with_database(async (place) => {
			const { owner, db, tenant, connection } = place;

			const factory_id = await make_factory(place, [
				'Writer',
				'Editor',
			]);

			const factory = await get_factory(db, tenant, factory_id);
			const writer = agent_of(factory, 'Writer');

			const thread = (await insert_factory_thread(
				db,
				tenant,
				factory_id,
				'Draft',
			))!;

			const sent = await enqueue_factory_message(
				db,
				tenant,
				factory_id,
				thread,
				{
					content: 'Draft the report.',
					idempotency_key: 'first',
					recipients: [
						{
							agent_id: writer,
							model_id: 'small',
							connection_id: connection,
						},
					],
				},
			);

			await expect(
				remove_factory_member(db, tenant, factory_id, writer),
			).rejects.toThrow('work in progress');

			await owner.query(
				"UPDATE runs SET status = 'done' WHERE id = $1",
				[sent.run_ids[0]],
			);
			await expect(
				remove_factory_member(
					db,
					tenant,
					factory_id,
					agent_of(factory, 'Lead'),
				),
			).rejects.toThrow('leads');

			await expect(
				remove_factory_member(db, tenant, factory_id, writer),
			).resolves.toEqual({
				factory_name: 'Desk',
				member_name: 'Writer',
			});

			const after = await get_factory(db, tenant, factory_id);

			expect(after?.members.map((item) => item.name)).toEqual([
				'Lead',
				'Editor',
			]);
			expect(after?.former_members?.map((item) => item.name)).toEqual(
				['Writer'],
			);
			// Its message and turn stay.
			expect(
				(
					await list_factory_messages(db, tenant, factory_id, thread)
				).map((message) => message.recipients),
			).toEqual([[writer]]);
			// It takes no new turn.
			await expect(
				enqueue_factory_message(db, tenant, factory_id, thread, {
					content: 'Again.',
					idempotency_key: 'second',
					recipients: [
						{
							agent_id: writer,
							model_id: 'small',
							connection_id: connection,
						},
					],
				}),
			).rejects.toThrow('No such factory member.');
			// The last member besides the lead stays.
			await expect(
				remove_factory_member(
					db,
					tenant,
					factory_id,
					agent_of(after, 'Editor'),
				),
			).rejects.toThrow('at least one member besides the lead');
		}),
);

integration(
	'a deleted factory takes its team and rooms; its runs, totals, project and versions stay',
	() =>
		with_database(async (place) => {
			const { owner, db, tenant, connection } = place;
			const factory_id = await make_factory(place, ['Writer']);
			const factory = await get_factory(db, tenant, factory_id);

			const thread = (await insert_factory_thread(
				db,
				tenant,
				factory_id,
				'Draft',
			))!;

			const sent = await enqueue_factory_message(
				db,
				tenant,
				factory_id,
				thread,
				{
					content: 'Draft the report.',
					idempotency_key: 'first',
					recipients: [
						{
							agent_id: agent_of(factory, 'Lead'),
							model_id: 'small',
							connection_id: connection,
						},
					],
				},
			);

			const run_id = sent.run_ids[0]!;

			// The lead asked the writer in a room of its own; the writer's
			// reply gave the lead a follow-up back in the first room.
			await ask_across_rooms(place, factory_id, thread, run_id);

			await owner.query(
				`INSERT INTO run_totals (run_id, tenant_id, work_id, work_started_at, factory_id, status, final)
				 VALUES ($1, $2, $1, now(), $3, 'done', true)`,
				[run_id, tenant, factory_id],
			);
			await owner.query(
				`INSERT INTO run_usage (run_id, model, tenant_id, cost) VALUES ($1, 'test/small', $2, 0.5)`,
				[run_id, tenant],
			);

			const project = (
				await owner.query<{ id: string }>(
					"INSERT INTO projects (tenant_id, name, factory_id) VALUES ($1, 'Desk', $2) RETURNING id",
					[tenant, factory_id],
				)
			).rows[0]!.id;

			await queue_change(
				db,
				tenant,
				{ kind: 'factory', id: factory_id },
				{
					request: 'Add an editor.',
					model: null,
					offered_models: [],
					offered_tools: [],
				},
			);

			await expect(
				delete_factory(db, tenant, factory_id),
			).rejects.toThrow('work in progress');

			await owner.query(
				"UPDATE runs SET status = 'done' WHERE id = $1",
				[run_id],
			);

			await expect(
				delete_factory(db, tenant, factory_id),
			).resolves.toEqual({ name: 'Desk', agents_deleted: 2 });
			expect(
				await get_factory(db, tenant, factory_id),
			).toBeUndefined();

			const left = await owner.query<Record<string, number>>(
				`SELECT
				   (SELECT count(*)::int FROM runs WHERE id = $1) AS runs,
				   (SELECT count(*)::int FROM run_totals WHERE run_id = $1 AND factory_id = $2) AS totals,
				   (SELECT count(*)::int FROM run_usage WHERE run_id = $1) AS usage,
				   (SELECT count(*)::int FROM projects WHERE id = $3 AND factory_id IS NULL) AS projects,
				   (SELECT count(*)::int FROM definition_versions WHERE entity_type = 'factory' AND entity_id = $2::text) > 0 AS versions,
				   (SELECT count(*)::int FROM factory_members WHERE factory_id = $2) AS members,
				   (SELECT count(*)::int FROM factory_messages WHERE factory_id = $2) AS messages,
				   (SELECT count(*)::int FROM starter_changes WHERE factory_id = $2) AS changes`,
				[run_id, factory_id, project],
			);

			expect(left.rows[0]).toEqual({
				runs: 1,
				totals: 1,
				usage: 1,
				projects: 1,
				versions: true,
				members: 0,
				messages: 0,
				changes: 0,
			});
			expect(
				await delete_factory(db, tenant, factory_id),
			).toBeUndefined();
		}),
);
