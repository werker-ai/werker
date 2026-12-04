import { first_page, type RunSpan } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { insert_audit_event } from '../audit.ts';
import { pg_test, test_database } from '../testing.ts';
import { read_work_breakdown } from '../totals/breakdown.ts';
import { read_cost_detail, read_cost_rows } from '../totals/costs.ts';
import { read_work_metrics } from '../totals/metrics.ts';
import {
	read_run_totals_source,
	runs_needing_totals,
	write_run_interventions,
	write_run_totals,
} from '../totals/write.ts';
import {
	read_failures,
	read_failures_page,
	read_run_stats,
	read_run_stats_page,
} from './span-lists.ts';
import {
	read_daily_stats,
	read_stats_totals,
	read_tool_stats,
} from './span-stats.ts';
import {
	list_run_spans,
	read_run_span,
	save_run_spans,
} from './spans.ts';
import {
	read_prices,
	read_run_meters,
	write_prices,
} from './spend.ts';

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

pg_test(
	'spans are per workspace, written once however often, and add up',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const workspace = randomUUID();
			const other = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now()), ($2::uuid, 'Two', $2::text, now())`,
				[workspace, other],
			);

			const connection = (
				await owner.query<{ id: string }>(
					"INSERT INTO connections (workspace_id, adapter) VALUES ($1, 'openai') RETURNING id",
					[workspace],
				)
			).rows[0]!.id;

			const agent = (
				await owner.query<{ id: string }>(
					"INSERT INTO agents (workspace_id, name, instructions) VALUES ($1, 'Counter', 'Count.') RETURNING id",
					[workspace],
				)
			).rows[0]!.id;

			const workflow = (
				await owner.query<{ id: string }>(
					"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Daily count', 'Counts.') RETURNING id",
					[workspace],
				)
			).rows[0]!.id;

			const run = (
				await owner.query<{ id: string }>(
					`INSERT INTO runs (workspace_id, connection_id, model_id, instructions, workflow_id, workflow)
					 VALUES ($1, $2, 'gpt', 'Count files', $3, $4) RETURNING id`,
					[
						workspace,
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

			await save_run_spans(db, workspace, run, spans);
			// The run's end writes them again, without their step.
			await save_run_spans(
				db,
				workspace,
				run,
				spans.map((item) => ({
					...item,
					conversation_kind: 'other' as const,
					step_position: null,
					step_resume: null,
				})),
			);

			const stored = await list_run_spans(db, workspace, run);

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

			// One span is read by its key, also only in its workspace.
			const key = { conversation_id: '7', span_key: 'tool:a' };

			expect(await read_run_span(db, workspace, run, key)).toEqual(
				stored[1],
			);
			expect(await read_run_span(db, other, run, key)).toBeNull();
			expect(
				await read_run_span(db, workspace, run, {
					...key,
					span_key: 'tool:missing',
				}),
			).toBeNull();

			const since = new Date(Date.now() - 86_400_000);

			const totals = await read_stats_totals(db, workspace, since);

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

			expect(await read_tool_stats(db, workspace, since)).toEqual([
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

			const daily = await read_daily_stats(
				db,
				workspace,
				since,
				'UTC',
			);

			expect(daily.reduce((sum, day) => sum + day.turns, 0)).toBe(2);

			// Long instructions, put back after: later checks read them.
			const instructions = await owner.query<{
				instructions: string;
			}>(
				`UPDATE runs SET instructions = repeat('x', 300)
				 FROM (SELECT instructions FROM runs WHERE id = $1) AS old
				 WHERE runs.id = $1 RETURNING old.instructions`,
				[run],
			);

			const [stats] = await read_run_stats(db, workspace, since, 10);

			// Only the start of the instructions, for the run's title.
			expect(stats?.instructions).toHaveLength(200);

			expect(stats).toMatchObject({
				run_id: run,
				workflow_name: 'Daily count',
				turns: 2,
				tool_errors: 1,
			});

			const failures = await read_failures(db, workspace, since, 10);

			expect(failures[0]?.instructions).toHaveLength(200);

			// A page is searched and filtered in the database.
			const found = await read_run_stats_page(db, workspace, since, {
				...first_page,
				search: 'xxx',
				filters: { run: ['Daily count'] },
			});

			expect(found.rows.map((row) => row.run_id)).toEqual([run]);
			expect(found.options['run']).toEqual([
				{ value: 'Daily count', count: 1 },
			]);
			expect(
				(
					await read_run_stats_page(db, workspace, since, {
						...first_page,
						search: 'nothing like this',
					})
				).total,
			).toBe(0);

			const tool_failures = await read_failures_page(
				db,
				workspace,
				since,
				{ ...first_page, filters: { kind: ['tool'] } },
			);

			expect(tool_failures.total).toBeGreaterThan(0);
			expect(
				tool_failures.rows.every(
					(failure) => failure.kind === 'tool',
				),
			).toBe(true);
			await owner.query(
				'UPDATE runs SET instructions = $2 WHERE id = $1',
				[run, instructions.rows[0]?.instructions],
			);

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
				await insert_audit_event(db, workspace, {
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
				await insert_audit_event(db, workspace, {
					action: 'service.called',
					source: 'agent',
					message: 'Search.',
					entities: [run_entity],
					data: { adapter: 'http', service: 'tavily' },
				});
			}

			const meters = await read_run_meters(db, workspace, run);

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

			// What a run's totals are worked out from: spend split by the
			// agent each step ran as, its meters, and what it belongs to.
			const source = await read_run_totals_source(db, workspace, run);

			expect(source).toMatchObject({
				status: 'queued',
				workflow_id: workflow,
				factory_id: null,
				work_id: run,
				stored_final: null,
				rerun_of: null,
				// What its work is compared across. The workflow has no
				// saved version.
				model_id: 'gpt',
				workflow_version: null,
				agent_version: null,
				factory_version: null,
				task_title: 'Count files',
				agents: [
					{
						agent_id: agent,
						turns: 2,
						model_cost: 0.03,
						// Two turns and the top-level tool call between them.
						work_ms: 6000,
						input_tokens: 200,
						output_tokens: 20,
						cache_read_tokens: 0,
						cache_write_tokens: 0,
					},
				],
				services: [{ run_id: run, service: 'tavily', calls: 3 }],
				interventions: { answers: 0, stops: 0, reruns: 0 },
			});
			// Its sandbox was deleted, so its time has stopped adding up.
			expect(source?.sandboxes).toEqual([
				expect.objectContaining({
					adapter: 'daytona',
					running: false,
				}),
			]);
			expect(await read_run_totals_source(db, other, run)).toBeNull();

			// No totals yet: the sweep is given the run, whatever its
			// workspace.
			expect(await runs_needing_totals(db, 10)).toEqual([
				{ run_id: run, workspace_id: workspace },
			]);

			const run_totals = {
				run_id: run,
				work_id: run,
				work_started_at: source!.work_started_at,
				workflow_id: workflow,
				agent_id: null,
				factory_id: null,
				thread_id: null,
				status: 'done' as const,
				final: true,
				finished_at: new Date(),
				turns: 2,
				work_ms: 6000,
				model_cost: 0.03,
				sandbox_seconds: 100,
				sandbox_cost: 0.002,
				service_calls: 3,
				// Calls with no price set.
				service_cost: null,
				interventions: 0,
				input_tokens: 200,
				output_tokens: 20,
				cache_read_tokens: 0,
				cache_write_tokens: 0,
				model_id: source!.model_id,
				workflow_version: 2,
				agent_version: null,
				factory_version: null,
				task_key: source!.task_key,
				task_title: source!.task_title,
			};

			await owner.query(
				"UPDATE runs SET status = 'done' WHERE id = $1",
				[run],
			);
			// Written twice: the second replaces the first.
			await write_run_totals(
				db,
				workspace,
				run_totals,
				source!.agents,
			);
			await write_run_totals(
				db,
				workspace,
				run_totals,
				source!.agents,
			);
			expect(await runs_needing_totals(db, 10)).toEqual([]);
			expect(
				(await read_run_totals_source(db, workspace, run))
					?.stored_final,
			).toBe(true);
			await write_run_interventions(db, workspace, run, 2);

			// The metrics per piece of work, for the workspace and the
			// workflow.
			const before = new Date(since.valueOf() - 86_400_000);

			const expected = {
				started: 1,
				finished: 1,
				done: 1,
				cost_total: 0.032,
				cost_typical: 0.032,
				cost_high: 0.032,
				cost_mean: 0.032,
				// The service calls had no price.
				complete: false,
				work_ms_typical: 6000,
				interventions: 2,
			};

			for (const scope of [
				{ kind: 'workspace' },
				{ kind: 'workflow', id: workflow },
			] as const) {
				const metrics = await read_work_metrics(
					db,
					workspace,
					scope,
					before,
					since,
				);

				expect(metrics.current).toMatchObject(expected);
				expect(metrics.previous).toMatchObject({ started: 0 });
			}

			// Another workflow's, an agent with no run of its own, and
			// another workspace's: no work.
			expect(
				(
					await read_work_metrics(
						db,
						workspace,
						{ kind: 'agent', id: agent },
						before,
						since,
					)
				).current.started,
			).toBe(0);
			expect(
				(
					await read_work_metrics(
						db,
						other,
						{ kind: 'workspace' },
						before,
						since,
					)
				).current.started,
			).toBe(0);

			// The same metrics split by version, model and task: one group
			// each, this run's.
			const group = { finished: 1, done: 1, cost_typical: 0.032 };

			for (const [by, key, title] of [
				['version', '2', null],
				['model', 'gpt', null],
				['task', source!.task_key, 'Count files'],
			] as const) {
				expect(
					await read_work_breakdown(
						db,
						workspace,
						{ kind: 'workflow', id: workflow },
						by,
						since,
						20,
					),
				).toEqual([
					expect.objectContaining({ ...group, key, title }),
				]);
			}

			// The workspace's work has no one definition to have versions of.
			expect(
				await read_work_breakdown(
					db,
					workspace,
					{ kind: 'workspace' },
					'version',
					since,
					20,
				),
			).toEqual([]);
			expect(
				await read_work_breakdown(
					db,
					other,
					{ kind: 'workspace' },
					'model',
					since,
					20,
				),
			).toEqual([]);

			// Costs: a row for the workflow, and one for the agent with its
			// model spend only, the run not being its own.
			const costs = await read_cost_rows(db, workspace, since);

			expect(costs.workflows).toEqual([
				expect.objectContaining({
					kind: 'workflow',
					id: workflow,
					name: 'Daily count',
					work: 1,
					cost_typical: 0.032,
					model_cost: 0.03,
					sandbox_cost: 0.002,
					sandbox_complete: true,
					service_calls: 3,
					service_cost: 0,
					service_complete: false,
					total: 0.032,
					input_tokens: 200,
				}),
			]);
			expect(costs.factories).toEqual([]);
			expect(costs.agents).toEqual([
				expect.objectContaining({
					kind: 'agent',
					id: agent,
					name: 'Counter',
					work: 1,
					model_cost: 0.03,
					sandbox_seconds: 0,
					service_calls: 0,
					service_complete: true,
					total: 0.03,
				}),
			]);
			expect(costs.total).toMatchObject({
				model_cost: 0.03,
				total: 0.032,
				service_complete: false,
			});

			const detail = await read_cost_detail(
				db,
				workspace,
				{ kind: 'workflow', id: workflow },
				since,
				20,
			);

			expect(detail.agents).toEqual([
				expect.objectContaining({ id: agent, runs: 1, turns: 2 }),
			]);
			expect(detail.work).toEqual([
				expect.objectContaining({
					work_id: run,
					run_id: run,
					thread_id: null,
					title: 'Count files',
					finished: true,
					done: true,
					runs: 1,
					total: 0.032,
					started_at: expect.stringMatching(
						/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
					),
				}),
			]);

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
			await drop();
		}
	},
	30_000,
);
