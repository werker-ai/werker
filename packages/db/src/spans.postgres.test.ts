import type { RunSpan } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import { insert_audit_event } from './audit.ts';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';
import {
	read_daily_stats,
	read_failures,
	read_run_stats,
	read_stats_totals,
	read_tool_stats,
} from './span-stats.ts';
import {
	read_prices,
	read_run_meters,
	read_spend,
	write_prices,
} from './spend.ts';
import { list_run_spans, save_run_spans } from './spans.ts';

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

const span = (change: Partial<RunSpan>): RunSpan => ({
	span_key: 'turn:1:0',
	conversation_id: '7',
	conversation_kind: 'step',
	step_resume: 0,
	step_position: 0,
	seq: 0,
	turn_index: 0,
	kind: 'turn',
	started_at: new Date(Date.now() - 60_000).toISOString(),
	duration_ms: 1000,
	model: 'openai/gpt',
	response_model: null,
	input_tokens: 100,
	output_tokens: 10,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd: 0.01,
	stop_reason: 'toolUse',
	tool_name: null,
	tool_call_id: null,
	parent_tool_call_id: null,
	turn_key: null,
	is_error: false,
	error_text: null,
	exit_code: null,
	input_summary: null,
	output_summary: null,
	...change,
});

integration(
	'spans are per tenant, written once however often, and add up',
	async () => {
		const name = `spans_${randomUUID().replaceAll('-', '')}`;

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

			const agent = (
				await owner.query<{ id: string }>(
					"INSERT INTO agents (tenant_id, name, instructions) VALUES ($1, 'Counter', 'Count.') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			const workflow = (
				await owner.query<{ id: string }>(
					"INSERT INTO workflows (tenant_id, name, description) VALUES ($1, 'Daily count', 'Counts.') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			const run = (
				await owner.query<{ id: string }>(
					`INSERT INTO runs (tenant_id, connection_id, model_id, instructions, workflow_id, workflow)
					 VALUES ($1, $2, 'gpt', 'Count files', $3, $4) RETURNING id`,
					[
						tenant,
						connection,
						workflow,
						JSON.stringify({
							steps: [
								{
									name: 'Count',
									instructions: 'Count.',
									agent: {
										id: agent,
										name: 'Counter',
										instructions: '',
									},
								},
							],
						}),
					],
				)
			).rows[0]!.id;

			const spans = [
				span({}),
				span({
					span_key: 'tool:a',
					kind: 'tool',
					seq: 1,
					model: null,
					input_tokens: 0,
					output_tokens: 0,
					cost_usd: 0,
					tool_name: 'code_mode',
					tool_call_id: 'a',
					turn_key: 'turn:1:0',
					duration_ms: 2000,
					is_error: true,
					error_text: 'boom',
					exit_code: 2,
				}),
				span({
					span_key: 'turn:5:0',
					seq: 2,
					turn_index: 1,
					duration_ms: 3000,
					cost_usd: 0.02,
					stop_reason: 'error',
					error_text: 'rate limited',
				}),
			];

			await save_run_spans(db, tenant, run, spans);
			// The run's end writes them again, without their step.
			await save_run_spans(
				db,
				tenant,
				run,
				spans.map((item) => ({
					...item,
					conversation_kind: 'other' as const,
					step_position: null,
					step_resume: null,
				})),
			);

			const stored = await list_run_spans(db, tenant, run);

			expect(stored).toHaveLength(3);
			expect(
				stored.every(
					(item) =>
						item.conversation_kind === 'step' &&
						item.step_position === 0,
				),
			).toBe(true);
			expect(stored[1]).toMatchObject({
				span_key: 'tool:a',
				error_text: 'boom',
				exit_code: 2,
				cost_usd: 0,
			});
			expect(await list_run_spans(db, other, run)).toEqual([]);

			const since = new Date(Date.now() - 86_400_000);

			const totals = await read_stats_totals(db, tenant, since);

			expect(totals).toMatchObject({
				runs: 1,
				turns: 2,
				tool_calls: 1,
				tool_errors: 1,
				input_tokens: 200,
				provider_p50_ms: 1000,
				provider_p95_ms: 3000,
			});
			expect(totals.cost_usd).toBeCloseTo(0.03);
			expect((await read_stats_totals(db, other, since)).turns).toBe(
				0,
			);

			expect(await read_tool_stats(db, tenant, since)).toEqual([
				{
					name: 'code_mode',
					calls: 1,
					errors: 1,
					total_ms: 2000,
					p50_ms: 2000,
					p95_ms: 2000,
					max_ms: 2000,
				},
			]);

			const daily = await read_daily_stats(db, tenant, since, 'UTC');

			expect(daily.reduce((sum, day) => sum + day.turns, 0)).toBe(2);

			const [stats] = await read_run_stats(db, tenant, since, 10);

			expect(stats).toMatchObject({
				run_id: run,
				workflow_name: 'Daily count',
				turns: 2,
				tool_errors: 1,
			});

			const failures = await read_failures(db, tenant, since, 10);

			expect(
				failures.map((failure) => [failure.kind, failure.span_id]),
			).toEqual(
				expect.arrayContaining([
					['tool', '7/tool:a'],
					['model', '7/model:turn:5:0'],
				]),
			);

			// Sandbox time with its size, and service calls, per run.
			const run_entity = {
				type: 'run',
				id: run,
				label: 'run',
			} as const;

			const sandbox = {
				type: 'sandbox',
				id: 'sb-1',
				label: 'sb-1',
				role: 'primary',
			} as const;

			for (const action of [
				'sandbox.created',
				'sandbox.deleted',
			] as const) {
				await insert_audit_event(db, tenant, {
					action,
					source: 'system',
					message: action,
					entities: [sandbox, run_entity],
					data: { adapter: 'daytona', cpus: 2, memory_mb: 4096 },
				});
			}

			await owner.query(
				`UPDATE audit_events SET at = now() - interval '100 seconds'
				 WHERE action = 'sandbox.created'`,
			);

			for (let call = 0; call < 3; call++) {
				await insert_audit_event(db, tenant, {
					action: 'service.called',
					source: 'agent',
					message: 'Search.',
					entities: [run_entity],
					data: { adapter: 'http', service: 'tavily' },
				});
			}

			const meters = await read_run_meters(db, tenant, run);

			expect(meters.sandboxes).toHaveLength(1);
			expect(meters.sandboxes[0]).toMatchObject({
				adapter: 'daytona',
				cpus: 2,
				memory_mb: 4096,
			});
			expect(meters.sandboxes[0]!.seconds).toBeGreaterThan(99);
			expect(meters.services).toEqual([
				{ run_id: run, service: 'tavily', calls: 3 },
			]);
			expect(
				(await read_run_meters(db, other, run)).services,
			).toEqual([]);

			// Spend is split by the agent each step ran as.
			const spend = await read_spend(db, tenant, since);

			expect(spend.runs).toEqual([
				expect.objectContaining({
					run_id: run,
					agent_id: agent,
					agent_name: 'Counter',
					workflow_name: 'Daily count',
					turns: 2,
				}),
			]);
			expect(spend.services).toHaveLength(1);

			// Prices: written only through the function.
			expect(await read_prices(db)).toEqual({
				sandboxes: [],
				services: [],
			});
			await write_prices(db, {
				sandboxes: [
					{
						adapter: 'daytona',
						cpu_second: 0.00001,
						gib_second: null,
					},
				],
				services: [{ service: 'tavily', per_call: 0.008 }],
			});
			expect(await read_prices(db)).toEqual({
				sandboxes: [
					{
						adapter: 'daytona',
						cpu_second: 0.00001,
						gib_second: null,
					},
				],
				services: [{ service: 'tavily', per_call: 0.008 }],
			});
			await expect(
				db.query(
					"INSERT INTO instance_prices (kind, key, per_call) VALUES ('service', 'x', 1)",
				),
			).rejects.toThrow();
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	30_000,
);
