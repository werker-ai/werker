import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';
import { read_run_usage_total } from './spend.ts';
import {
	add_run_usage,
	list_run_usage,
	save_run_usage,
} from './usage.ts';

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

const spent = (model: string, input: number, cost: number) => ({
	model,
	input_tokens: input,
	output_tokens: 10,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost,
});

integration(
	"a run's session total never replaces calls made outside it",
	async () => {
		const name = `usage_${randomUUID().replaceAll('-', '')}`;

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
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[tenant],
			);

			const connection = (
				await owner.query<{ id: string }>(
					"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'openai') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			const run = (
				await owner.query<{ id: string }>(
					`INSERT INTO runs (tenant_id, connection_id, model_id, instructions)
					 VALUES ($1, $2, 'gpt', 'Rank the rows') RETURNING id`,
					[tenant, connection],
				)
			).rows[0]!.id;

			// The read-along check, before the session starts.
			await add_run_usage(db, tenant, run, [
				spent('typesafe/jev', 100, 0.001),
			]);
			// The agent calls tools.classify: the session total has the
			// same classifier model, written at a step's end and again at
			// the run's.
			await save_run_usage(db, tenant, run, [
				spent('openai/gpt', 1000, 0.05),
				spent('typesafe/jev', 300, 0.003),
			]);
			await save_run_usage(db, tenant, run, [
				spent('openai/gpt', 2000, 0.1),
				spent('typesafe/jev', 500, 0.005),
			]);
			// The outcome label after the run.
			await add_run_usage(db, tenant, run, [
				spent('typesafe/jev', 50, 0.0005),
			]);

			expect(await list_run_usage(db, tenant, run)).toEqual([
				spent('openai/gpt', 2000, 0.1),
				{
					...spent('typesafe/jev', 650, 0.0065),
					output_tokens: 30,
				},
			]);
			expect(await read_run_usage_total(db, tenant, run)).toEqual({
				cost: 0.1065,
				tokens: 2000 + 10 + 650 + 30,
			});
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	30_000,
);
