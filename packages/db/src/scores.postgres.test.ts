import { builtin_scores } from '@werkerai/domain';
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
	claim_next_run_score,
	insert_run_scores,
	list_applicable_scores,
	list_run_scores,
	list_score_definitions,
	queue_score_backfill,
	read_score_job,
	read_score_overview,
	save_run_score,
	save_score_definition,
} from './scores.ts';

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

const verdict = {
	status: 'fail',
	reason: 'The result misses the task. (20% yes)',
	judge: 'classify@1 openai/judge',
	input_tokens: 900,
	output_tokens: 4,
	cost_usd: 0.002,
} as const;

integration(
	'scores are per tenant, queued once per run and definition, and counted',
	async () => {
		const name = `scores_${randomUUID().replaceAll('-', '')}`;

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

			const one = async (sql: string, values: unknown[]) =>
				(await owner.query<{ id: string }>(sql, values)).rows[0]!.id;

			const connection = await one(
				"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'openai') RETURNING id",
				[tenant],
			);

			const agent = await one(
				"INSERT INTO agents (tenant_id, name, instructions) VALUES ($1, 'Counter', 'Count.') RETURNING id",
				[tenant],
			);

			const workflow = await one(
				"INSERT INTO workflows (tenant_id, name, description) VALUES ($1, 'Daily count', 'Counts.') RETURNING id",
				[tenant],
			);

			// `ago` minutes since it finished; a workflow run uses the agent in a step.
			const run = (
				status: string,
				ago: number,
				in_workflow: boolean,
			) =>
				one(
					`INSERT INTO runs (tenant_id, connection_id, model_id,
					   instructions, status, result, finished_at, workflow_id, workflow)
					 VALUES ($1, $2, 'gpt', 'Count files', $3, 'Counted 3.',
					   now() - make_interval(mins => $4), $5, $6) RETURNING id`,
					[
						tenant,
						connection,
						status,
						ago,
						in_workflow ? workflow : null,
						in_workflow
							? JSON.stringify({
									steps: [
										{
											name: 'Count',
											instructions: 'Count the files.',
											agent: { id: agent, name: 'Counter' },
										},
									],
								})
							: null,
					],
				);

			const newest = await run('done', 1, true);
			const failed = await run('failed', 2, false);
			const oldest = await run('done', 3, true);
			const cancelled = await run('cancelled', 0, true);

			// A tenant is given the built-in definitions once.
			const definitions = await list_score_definitions(db, tenant);

			expect(definitions.map((item) => item.builtin)).toEqual(
				builtin_scores.map((item) => item.key),
			);
			expect(await list_score_definitions(db, tenant)).toHaveLength(
				builtin_scores.length,
			);

			const builtin = definitions[0]!;

			// A scope must be the tenant's own agent, workflow or factory.
			expect(
				await save_score_definition(db, other, null, {
					name: 'Theirs',
					question: 'Did it count?',
					scope_kind: 'agent',
					scope_id: agent,
					sample_percent: 100,
					enabled: true,
					include_trace: false,
				}),
			).toEqual({ problem: 'scope' });

			const saved = await save_score_definition(db, tenant, null, {
				name: 'Counted',
				question: 'Did it count?',
				scope_kind: 'agent',
				scope_id: agent,
				sample_percent: 50,
				enabled: true,
				include_trace: true,
			});

			if (!('id' in saved)) throw new Error('definition not saved');

			const scoped = (await list_score_definitions(db, tenant)).find(
				(item) => item.id === saved.id,
			);

			expect(scoped).toMatchObject({
				scope_name: 'Counter',
				sample_percent: 50,
				include_trace: true,
				builtin: null,
			});
			// Another tenant cannot change it.
			expect(
				await save_score_definition(db, other, saved.id, {
					...scoped!,
					scope_kind: 'all',
					scope_id: null,
				}),
			).toEqual({ problem: 'missing' });

			// Scope: the agent's definition applies to the workflow run
			// with its step, not to the run without it; a cancelled run
			// is never scored.
			const ids = async (run_id: string) =>
				(await list_applicable_scores(db, tenant, run_id)).map(
					(item) => item.id,
				);

			expect(await ids(newest)).toContain(saved.id);
			expect(await ids(failed)).not.toContain(saved.id);
			expect(await ids(failed)).toContain(builtin.id);
			expect(await ids(cancelled)).toEqual([]);
			expect(await list_applicable_scores(db, other, newest)).toEqual(
				[],
			);

			// Queued once per run and definition, however often asked.
			expect(
				await insert_run_scores(db, tenant, newest, [saved.id]),
			).toBe(1);
			expect(
				await insert_run_scores(db, tenant, newest, [saved.id]),
			).toBe(0);

			// Score the last 2 runs: the newest is already queued.
			expect(
				await queue_score_backfill(db, tenant, saved.id, 2),
			).toBe(1);
			expect(await queue_score_backfill(db, other, saved.id, 2)).toBe(
				null,
			);

			const claimed = await claim_next_run_score(db, '30 seconds');

			expect(claimed).toEqual({
				score_run_id: newest,
				score_definition_id: saved.id,
				score_tenant_id: tenant,
			});

			const job = await read_score_job(db, tenant, newest, saved.id);

			expect(job).toMatchObject({
				question: 'Did it count?',
				status: 'done',
				result: 'Counted 3.',
				steps: [{ name: 'Count', instructions: 'Count the files.' }],
			});
			expect(
				await read_score_job(db, other, newest, saved.id),
			).toBeUndefined();

			const key = {
				run_id: newest,
				definition_id: saved.id,
				question: job!.question,
			};

			// The first verdict stands; a second worker's is dropped.
			expect(await save_run_score(db, tenant, key, verdict)).toBe(
				true,
			);
			expect(
				await save_run_score(db, tenant, key, {
					...verdict,
					status: 'pass',
				}),
			).toBe(false);
			expect(
				await read_score_job(db, tenant, newest, saved.id),
			).toBeUndefined();

			// The other queued score is claimed next, and only once
			// while its lease lasts.
			expect(
				(await claim_next_run_score(db, '30 seconds'))?.score_run_id,
			).toBe(oldest);
			expect(await claim_next_run_score(db, '30 seconds')).toBe(null);

			await save_run_score(
				db,
				tenant,
				{ ...key, run_id: oldest },
				{
					status: 'not_scored',
					reason: 'Not scored: no judge available.',
					judge: null,
					input_tokens: null,
					output_tokens: null,
					cost_usd: null,
				},
			);

			// A run that could not be scored is tried again when asked.
			expect(
				await queue_score_backfill(db, tenant, saved.id, 5),
			).toBe(1);

			const scores = await list_run_scores(db, tenant, newest);

			expect(scores).toHaveLength(1);
			expect(scores[0]).toMatchObject({
				definition_name: 'Counted',
				status: 'fail',
				reason: verdict.reason,
				judge: verdict.judge,
				input_tokens: 900,
				cost_usd: 0.002,
				source: 'run_end',
			});
			expect(await list_run_scores(db, other, newest)).toEqual([]);

			const overview = await read_score_overview(
				db,
				tenant,
				new Date(Date.now() - 86_400_000),
			);

			expect(
				overview.counts.find(
					(item) => item.definition_id === saved.id,
				),
			).toMatchObject({
				passed: 0,
				failed: 1,
				not_scored: 0,
				queued: 1,
				cost_usd: 0.002,
			});
			expect(overview.failures).toEqual([
				expect.objectContaining({
					run_id: newest,
					workflow_name: 'Daily count',
					reason: verdict.reason,
				}),
			]);

			// The judge's spend is not the run's.
			const usage = await owner.query(
				'SELECT 1 FROM run_usage UNION ALL SELECT 1 FROM run_spans',
			);

			expect(usage.rowCount).toBe(0);

			// The app role cannot delete a verdict.
			await expect(
				db.with_tenant(tenant, (client) =>
					client.query('DELETE FROM run_scores'),
				),
			).rejects.toThrow(/permission denied/);
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	60_000,
);
