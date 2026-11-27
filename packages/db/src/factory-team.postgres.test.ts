import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';
import {
	get_factory,
	insert_factory,
	insert_factory_thread,
	update_factory_member,
} from './factories.ts';
import { enqueue_factory_message } from './factory-rooms.ts';
import {
	apply_team_setup,
	get_team_setup,
	load_team_setup,
	queue_team_setup,
	record_team_setup_failure,
} from './factory-team.ts';
import { cancel_run, claim_next_run, finish_run } from './runs.ts';
import { read_run_totals_source } from './totals/write.ts';

// Opt in against a disposable Postgres server, never the normal development DB.
// The case creates and drops its own database on this port.
const integration =
	process.env.WERKER_CONNECTIONS_PG_TEST === '1' ? test : test.skip;

const port = process.env.WERKER_PG_TEST_PORT || '55445';

const schema = readFileSync(
	new URL('../sql/001_schema.sql', import.meta.url),
	'utf8',
);

function database_url(url: string, database: string) {
	const parsed = new URL(url);
	parsed.pathname = `/${database}`;

	return parsed.href;
}

const member = (name: string, tools: string[] = []) => ({
	name,
	responsibilities: `${name} owns its part.`,
	instructions: `You are the ${name}.`,
	tools,
});

const team = {
	lead: member('Editor'),
	specialists: [
		// The specialist has no Git tool: it is narrowed away, never granted.
		// Its sandbox starts from the image the generator picked for it.
		{
			...member('Researcher', ['shell', 'github_git']),
			sandbox_image: 'python:3.13-slim',
		},
		member('Writer', ['classify']),
	],
};

integration(
	'a team is written from its brief once, by the run that holds it, and never while the team works',
	async () => {
		const name = `factory_team_${randomUUID().replaceAll('-', '')}`;

		const server = new pg.Pool({
			connectionString: database_url(
				local_owner_url(port),
				'postgres',
			),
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

			const connection = (
				await owner.query<{ id: string }>(
					"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'test') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			const factory_id = await insert_factory(db, tenant, {
				name: 'Briefings',
				description: 'Research competitors and write a briefing.',
				members: [
					{
						agent: { name: 'Factory lead', instructions: 'Lead.' },
						role: 'lead',
						responsibilities: 'Coordinate.',
						model_id: 'big',
						allowed_tools: [],
					},
					{
						agent: {
							name: 'Unassigned specialist',
							instructions: 'Work.',
						},
						role: 'member',
						responsibilities: 'Do the work.',
						model_id: 'small',
						allowed_tools: ['shell', 'classify'],
					},
				],
			});

			const members = async () =>
				(await get_factory(db, tenant, factory_id))!.members.map(
					({ id: _id, agent_id: _agent, team_id: _team, ...rest }) =>
						rest,
				);

			const preset_team = await members();
			const queue = { factory_id, connection_id: connection };

			expect(await get_team_setup(db, tenant, factory_id)).toBeNull();

			// Queued once: asking again while it is under way gives the same run.
			const queued = await queue_team_setup(db, tenant, {
				...queue,
				model_id: 'big',
			});

			expect(queued).toMatchObject({ queued: true });

			const run_id = queued!.run_id;

			expect(
				await queue_team_setup(db, tenant, {
					...queue,
					model_id: 'big',
				}),
			).toEqual({ run_id, queued: false });
			expect(
				await get_team_setup(db, tenant, factory_id),
			).toMatchObject({ run_id, status: 'working', error: null });

			// Another tenant neither sees nor starts it.
			expect(await get_team_setup(db, other, factory_id)).toBeNull();
			expect(await load_team_setup(db, other, run_id)).toBeNull();
			expect(
				await queue_team_setup(db, other, {
					...queue,
					model_id: 'big',
				}),
			).toBeUndefined();

			expect(await load_team_setup(db, tenant, run_id)).toMatchObject(
				{
					factory_id,
					factory_name: 'Briefings',
					brief: 'Research competitors and write a briefing.',
					applied: false,
					preset_tools: null,
					members: [
						{ role: 'lead', name: 'Factory lead', model_id: 'big' },
						{ role: 'member', allowed_tools: ['shell', 'classify'] },
					],
				},
			);

			const thread_id = (await insert_factory_thread(
				db,
				tenant,
				factory_id,
				'Plan',
			))!;

			const lead = (await get_factory(db, tenant, factory_id))!
				.members[0]!;

			const message = (key: string) =>
				enqueue_factory_message(db, tenant, factory_id, thread_id, {
					content: 'Hello',
					idempotency_key: key,
					recipients: [
						{
							agent_id: lead.agent_id,
							model_id: 'big',
							connection_id: connection,
						},
					],
				});

			// While it is being set up no turn is queued and no member edited.
			await expect(message('early')).rejects.toThrow(
				'The team is being set up.',
			);
			await expect(
				update_factory_member(db, tenant, factory_id, lead.id, {
					responsibilities: 'Mine',
					model_id: 'big',
					allowed_tools: [],
				}),
			).rejects.toThrow('work in progress');

			// Only the attempt that holds the run writes the team.
			await expect(
				apply_team_setup(db, tenant, run_id, 1, team),
			).rejects.toThrow('no longer holds');

			const claimed = (await claim_next_run(db, '1 minute'))!;

			expect(claimed.run_id).toBe(run_id);
			await expect(
				apply_team_setup(
					db,
					tenant,
					run_id,
					claimed.run_attempts + 1,
					team,
				),
			).rejects.toThrow('no longer holds');
			expect(await members()).toEqual(preset_team);

			expect(
				await apply_team_setup(
					db,
					tenant,
					run_id,
					claimed.run_attempts,
					team,
				),
			).toBe(true);

			const written = [
				{
					role: 'lead',
					name: 'Editor',
					instructions: 'You are the Editor.',
					responsibilities: 'Editor owns its part.',
					model_id: 'big',
					allowed_tools: [],
					sandbox_image: null,
				},
				{
					role: 'member',
					name: 'Researcher',
					instructions: 'You are the Researcher.',
					responsibilities: 'Researcher owns its part.',
					model_id: 'small',
					allowed_tools: ['shell'],
					sandbox_image: 'python:3.13-slim',
				},
				{
					role: 'member',
					name: 'Writer',
					instructions: 'You are the Writer.',
					responsibilities: 'Writer owns its part.',
					// An added specialist runs on the first specialist's model.
					model_id: 'small',
					allowed_tools: ['classify'],
					sandbox_image: null,
				},
			];

			const sorted = (list: { name: string }[]) =>
				[...list].sort((a, b) => a.name.localeCompare(b.name));

			expect(sorted(await members())).toEqual(written);

			// One new version of the factory, Werker's own, to restore from.
			const versions = await owner.query(
				`SELECT version, source, reason FROM definition_versions
				 WHERE entity_type = 'factory' AND entity_id = $1 ORDER BY version`,
				[factory_id],
			);

			expect(versions.rows).toMatchObject([
				{ version: 1 },
				{
					version: 2,
					source: 'system',
					reason: 'Team set up from the brief',
				},
			]);

			// A retried or re-claimed run writes nothing more.
			expect(
				await apply_team_setup(
					db,
					tenant,
					run_id,
					claimed.run_attempts,
					{ ...team, lead: member('Someone else') },
				),
			).toBe(false);
			expect(sorted(await members())).toEqual(written);
			expect(await load_team_setup(db, tenant, run_id)).toMatchObject(
				{ applied: true },
			);

			// The team is written, so it is done and can be given work.
			expect(
				await get_team_setup(db, tenant, factory_id),
			).toMatchObject({ run_id, status: 'done', error: null });

			const turn = await message('after');

			expect(turn.run_ids).toHaveLength(1);
			await finish_run(
				db,
				tenant,
				run_id,
				{ status: 'done', result: 'Team written.', error: null },
				claimed.run_attempts,
			);

			// The run's spend is its factory's.
			await owner.query(
				`INSERT INTO run_spans (tenant_id, run_id, conversation_id, span_key, conversation_kind, kind, started_at, cost_usd)
				 VALUES ($1, $2, 'c', 'turn:1:1', 'generation', 'turn', now(), 0.25)`,
				[tenant, run_id],
			);

			expect(
				await read_run_totals_source(db, tenant, run_id),
			).toMatchObject({
				factory_id,
				// Not a request in a room: the run is its own piece of work.
				thread_id: null,
				work_id: run_id,
				status: 'done',
				agents: [expect.objectContaining({ model_cost: 0.25 })],
			});

			// Not while the team is working.
			await expect(
				queue_team_setup(db, tenant, { ...queue, model_id: 'big' }),
			).rejects.toThrow('work in progress');

			const edit = () =>
				update_factory_member(db, tenant, factory_id, lead.id, {
					responsibilities: 'Plans the week.',
					model_id: 'big',
					allowed_tools: [],
				});

			// Nor is a member edited while a turn is queued; once the
			// team is idle and written, it is.
			await expect(edit()).rejects.toThrow('work in progress');
			await cancel_run(db, tenant, turn.run_ids[0]!);
			expect(await edit()).toBe(true);

			// A setup that fails leaves the team as it was, and says why.
			const before_failure = sorted(await members());

			const again = await queue_team_setup(
				db,
				tenant,
				{
					...queue,
					model_id: 'big',
					brief: ' Write release notes. ',
				},
				{ source: 'user', actor_label: 'person@example.com' },
			);

			expect(again).toMatchObject({ queued: true });
			expect(
				(await get_factory(db, tenant, factory_id))?.description,
			).toBe('Write release notes.');

			const second = (await claim_next_run(db, '1 minute'))!;

			expect(second.run_id).toBe(again!.run_id);
			await finish_run(
				db,
				tenant,
				second.run_id,
				{ status: 'failed', result: null, error: 'model error' },
				second.run_attempts,
			);
			expect(
				await get_team_setup(db, tenant, factory_id),
			).toMatchObject({
				run_id: second.run_id,
				status: 'failed',
				error: 'model error',
			});
			expect(sorted(await members())).toEqual(before_failure);

			// One that could not be queued is recorded with its reason.
			await record_team_setup_failure(
				db,
				tenant,
				factory_id,
				'No connection offers model big.',
			);
			expect(
				await get_team_setup(db, tenant, factory_id),
			).toMatchObject({
				run_id: null,
				status: 'failed',
				error: 'No connection offers model big.',
			});

			// A factory without a brief has nothing to set up from.
			const blank = await insert_factory(db, tenant, {
				name: 'Blank',
				description: '',
				members: [
					{
						agent: { name: 'Lead', instructions: 'Lead.' },
						role: 'lead',
						responsibilities: 'Coordinate.',
						model_id: 'big',
					},
				],
			});

			await expect(
				queue_team_setup(db, tenant, {
					factory_id: blank,
					connection_id: connection,
					model_id: 'big',
				}),
			).rejects.toThrow('Say what the team works on first.');
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	30_000,
);

/** A fresh database with the schema, a tenant and a connection. */
async function fresh_database() {
	const name = `factory_teams_${randomUUID().replaceAll('-', '')}`;

	const server = new pg.Pool({
		connectionString: database_url(local_owner_url(port), 'postgres'),
	});

	await server.query(`CREATE DATABASE "${name}"`);

	const owner = new pg.Pool({
		connectionString: database_url(local_owner_url(port), name),
	});

	const db = create_db(database_url(local_app_url(port), name));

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

	return {
		db,
		owner,
		tenant,
		connection,
		close: async () => {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		},
	};
}

integration(
	'a team setup writes teams: renamed, added, members moved and led, and folded back into one',
	async () => {
		const { db, tenant, connection, close } = await fresh_database();

		try {
			const factory_id = await insert_factory(db, tenant, {
				name: 'Product',
				description: 'Build and document a product.',
				members: [
					{
						agent: { name: 'Factory lead', instructions: 'Lead.' },
						role: 'lead',
						responsibilities: 'Coordinate.',
						model_id: 'big',
						allowed_tools: [],
					},
					...['First', 'Second'].map((name) => ({
						agent: { name, instructions: 'Work.' },
						role: 'member' as const,
						responsibilities: 'Do the work.',
						model_id: 'small',
						allowed_tools: ['shell'],
					})),
				],
			});

			const setup = async () => {
				const queued = await queue_team_setup(db, tenant, {
					factory_id,
					connection_id: connection,
					model_id: 'big',
				});

				const claimed = (await claim_next_run(db, '1 minute'))!;

				expect(claimed.run_id).toBe(queued!.run_id);

				return claimed;
			};

			const finish = (run: {
				run_id: string;
				run_attempts: number;
			}) =>
				finish_run(
					db,
					tenant,
					run.run_id,
					{ status: 'done', result: 'Team written.', error: null },
					run.run_attempts,
				);

			const shape = async () => {
				const factory = (await get_factory(db, tenant, factory_id))!;

				return {
					teams: factory.teams.map(({ name, purpose }) => [
						name,
						purpose,
					]),
					members: factory.members.map((item) => [
						item.name,
						item.role,
						factory.teams.find((team) => team.id === item.team_id)
							?.name ?? null,
					]),
				};
			};

			const first_room = (await insert_factory_thread(
				db,
				tenant,
				factory_id,
				'Plan',
			))!;

			const split = await setup();

			const into_teams = {
				lead: member('Head'),
				specialists: [],
				teams: [
					{
						name: 'Build',
						purpose: 'Builds it.',
						lead: member('Build lead', ['shell']),
						members: [member('Builder', ['shell'])],
					},
					{
						name: 'Docs',
						purpose: 'Documents it.',
						lead: member('Docs lead', ['shell']),
						members: [member('Writer')],
					},
				],
			};

			expect(
				await apply_team_setup(
					db,
					tenant,
					split.run_id,
					split.run_attempts,
					into_teams,
				),
			).toBe(true);

			// The members it had take the first places; the rest are added.
			expect(await shape()).toEqual({
				teams: [
					['Build', 'Builds it.'],
					['Docs', 'Documents it.'],
				],
				members: [
					['Head', 'lead', null],
					['Build lead', 'team_lead', 'Build'],
					['Builder', 'member', 'Build'],
					['Docs lead', 'team_lead', 'Docs'],
					['Writer', 'member', 'Docs'],
				],
			});

			const source = (await load_team_setup(
				db,
				tenant,
				split.run_id,
			))!;

			expect(source.teams.map((team) => team.name)).toEqual([
				'Build',
				'Docs',
			]);
			expect(source.members.map((item) => item.role)).toEqual([
				'lead',
				'team_lead',
				'member',
				'team_lead',
				'member',
			]);

			// The room of the one team is now the renamed first team's.
			const docs = (await get_factory(db, tenant, factory_id))!
				.teams[1]!;

			const docs_room = (await insert_factory_thread(
				db,
				tenant,
				factory_id,
				'Docs plan',
				docs.id,
			))!;

			await finish(split);

			// Shaped again as one team: the first team stays, the team
			// leads become members, and the removed team's room the leads'.
			const fold = await setup();

			expect(
				await apply_team_setup(
					db,
					tenant,
					fold.run_id,
					fold.run_attempts,
					{
						lead: member('Head'),
						specialists: ['A', 'B', 'C', 'D'].map((name) =>
							member(name),
						),
					},
				),
			).toBe(true);

			const folded = await shape();

			// Members of one team are in the order they joined (by ID).
			expect(folded.teams).toEqual([['Build', 'Builds it.']]);
			expect(folded.members[0]).toEqual(['Head', 'lead', null]);
			expect(
				folded.members
					.slice(1)
					.sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
			).toEqual([
				['A', 'member', 'Build'],
				['B', 'member', 'Build'],
				['C', 'member', 'Build'],
				['D', 'member', 'Build'],
			]);

			const rooms = await db.with_tenant(tenant, (client) =>
				client.query<{ id: string; team_id: string | null }>(
					'SELECT id, team_id FROM factory_threads WHERE factory_id = $1',
					[factory_id],
				),
			);

			const team_of_room = (id: string) =>
				rooms.rows.find((row) => row.id === id)?.team_id;

			expect(team_of_room(first_room)).toBe(
				(await get_factory(db, tenant, factory_id))!.teams[0]!.id,
			);
			expect(team_of_room(docs_room)).toBeNull();
		} finally {
			await close();
		}
	},
	30_000,
);
