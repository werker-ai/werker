import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';
import { get_run } from './run-reads.ts';
import { list_saved_items } from './saved-items.ts';

// Opt in against a disposable Postgres server, never the normal
// development DB. The case creates and drops its own database.
const integration =
	process.env.WERKER_CONNECTIONS_PG_TEST === '1' ? test : test.skip;

const port = process.env.WERKER_PG_TEST_PORT ?? '55440';

const schema = readFileSync(
	new URL('../sql/001_schema.sql', import.meta.url),
	'utf8',
);

function database_url(url: string, database: string) {
	const parsed = new URL(url);
	parsed.pathname = `/${database}`;

	return parsed.href;
}

integration(
	'saved work that runs as it is, and the offers a run waits at',
	async () => {
		const name = `saved_${randomUUID().replaceAll('-', '')}`;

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

			const insert = async (sql: string, values: unknown[]) =>
				(await owner.query<{ id: string }>(sql, values)).rows[0]!.id;

			const agent = await insert(
				"INSERT INTO agents (tenant_id, name, instructions, task) VALUES ($1, 'Haiku', 'Writes.', 'Write a haiku.') RETURNING id",
				[tenant],
			);

			await insert(
				"INSERT INTO agents (tenant_id, name, instructions) VALUES ($1, 'No task', 'Helps.') RETURNING id",
				[tenant],
			);
			await insert(
				"INSERT INTO agents (tenant_id, name, instructions, task) VALUES ($1, 'Theirs', 'Writes.', 'Write.') RETURNING id",
				[other],
			);

			const workflow = await insert(
				"INSERT INTO workflows (tenant_id, name, description) VALUES ($1, 'Bees', 'Facts, then a haiku.') RETURNING id",
				[tenant],
			);

			await owner.query(
				"INSERT INTO workflow_steps (workflow_id, position, tenant_id, name, agent_id, instructions) VALUES ($1, 0, $2, 'Write', $3, 'Write.')",
				[workflow, tenant, agent],
			);
			await insert(
				"INSERT INTO workflows (tenant_id, name, description) VALUES ($1, 'Empty', 'Nothing yet.') RETURNING id",
				[tenant],
			);

			// Workflows with steps and agents with a task; the tenant's own.
			expect(
				(await list_saved_items(db, tenant, 40)).toSorted((a, b) =>
					a.name.localeCompare(b.name),
				),
			).toEqual([
				{
					kind: 'workflow',
					id: workflow,
					name: 'Bees',
					does: 'Facts, then a haiku.',
				},
				{
					kind: 'agent',
					id: agent,
					name: 'Haiku',
					does: 'Write a haiku.',
				},
			]);
			expect(await list_saved_items(db, tenant, 1)).toHaveLength(1);

			const offers = [
				{
					kind: 'agent',
					id: agent,
					name: 'Haiku',
					does: 'Write a haiku.',
					probability: 0.93,
				},
			];

			const connection = await insert(
				"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'openai') RETURNING id",
				[tenant],
			);

			const run = await insert(
				`INSERT INTO runs (tenant_id, connection_id, model_id, instructions, status, pause)
				 VALUES ($1, $2, 'gpt', 'Write a haiku', 'needs_input', $3) RETURNING id`,
				[
					tenant,
					connection,
					JSON.stringify({
						index: -1,
						needs: 'x',
						outputs: [],
						offers,
					}),
				],
			);

			expect((await get_run(db, tenant, run))?.offers).toEqual(
				offers,
			);
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	30_000,
);
