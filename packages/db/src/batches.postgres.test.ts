import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import { list_batch, queue_batch } from './batches.ts';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';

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

const job = (key: string) => ({
	key,
	label: `PR ${key}`,
	workflow: {
		steps: [{ name: 'Check', instructions: `Check ${key}.` }],
	},
});

integration(
	'a batch queues one job per item ever, per workflow, and runs no more of them at once than its cap',
	async () => {
		const name = `batches_${randomUUID().replaceAll('-', '')}`;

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
					"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'openai') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			const workflow = (
				await owner.query<{ id: string }>(
					"INSERT INTO workflows (tenant_id, name, description) VALUES ($1, 'Renovate', '') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			// The listing runs have ended, so only jobs are claimed.
			const parent = async (workflow_id: string | null) =>
				(
					await owner.query<{ id: string }>(
						`INSERT INTO runs (tenant_id, connection_id, model_id, instructions, workflow_id, status)
						 VALUES ($1, $2, 'gpt', 'List the PRs', $3, 'done') RETURNING id`,
						[tenant, connection, workflow_id],
					)
				).rows[0]!.id;

			const queue = (run_id: string, keys: string[]) =>
				queue_batch(db, tenant, run_id, {
					position: 1,
					concurrency: 2,
					jobs: keys.map(job),
				});

			await expect(queue(await parent(null), ['a'])).rejects.toThrow(
				'needs a saved workflow',
			);

			const today = await parent(workflow);

			expect(await queue(today, ['a', 'b', 'c'])).toEqual({
				jobs: 3,
				skipped: 0,
			});
			// The step replayed: the same batch, nothing added.
			expect(await queue(today, ['a', 'b', 'c'])).toEqual({
				jobs: 3,
				skipped: 0,
			});

			// Tomorrow lists one it has run and one new.
			const tomorrow = await parent(workflow);

			expect(await queue(tomorrow, ['b', 'd'])).toEqual({
				jobs: 1,
				skipped: 1,
			});

			const jobs = await list_batch(db, tenant, today);

			expect(jobs).toMatchObject([
				{ key: 'a', label: 'PR a', status: 'queued', result: null },
				{ key: 'b', label: 'PR b', status: 'queued' },
				{ key: 'c', label: 'PR c', status: 'queued' },
			]);

			const { rows: given } = await owner.query<{
				workflow: unknown;
				workflow_id: string;
				instructions: string;
			}>(
				'SELECT workflow, workflow_id, instructions FROM runs WHERE id = $1',
				[jobs[0]!.run_id],
			);

			expect(given[0]).toEqual({
				workflow: job('a').workflow,
				workflow_id: workflow,
				instructions: 'PR a',
			});

			// Two of today's run at once; tomorrow's own job is not held back.
			const claim = async () =>
				(
					await owner.query<{ run_id: string }>(
						"SELECT run_id FROM claim_next_run('5 minutes')",
					)
				).rows[0]?.run_id;

			const [tomorrows] = await list_batch(db, tenant, tomorrow);

			expect([await claim(), await claim(), await claim()]).toEqual([
				jobs[0]!.run_id,
				jobs[1]!.run_id,
				tomorrows!.run_id,
			]);
			expect(await claim()).toBeUndefined();

			await owner.query(
				"UPDATE runs SET status = 'done', result = 'Tests pass.' WHERE id = $1",
				[jobs[0]!.run_id],
			);
			expect(await claim()).toBe(jobs[2]!.run_id);
			expect((await list_batch(db, tenant, today))[0]).toMatchObject({
				status: 'done',
				result: 'Tests pass.',
			});

			// Another tenant sees none of it.
			expect(await list_batch(db, other, today)).toEqual([]);
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	30_000,
);
