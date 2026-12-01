import * as db_api from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	record_run_totals,
	run_totals,
	sweep_run_totals,
} from './totals.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	read_prices: vi.fn(),
	read_run_totals_source: vi.fn(),
	runs_needing_totals: vi.fn(),
	write_run_interventions: vi.fn(),
	write_run_totals: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as db_api.Db;

const prices = {
	sandboxes: [
		{
			adapter: 'daytona' as const,
			cpu_second: 0.0001,
			gib_second: null,
		},
	],
	services: [],
};

const agent = (
	change: Partial<db_api.AgentSpend>,
): db_api.AgentSpend => ({
	agent_id: 'a1',
	turns: 2,
	model_cost: 0.1,
	work_ms: 4000,
	input_tokens: 100,
	output_tokens: 10,
	cache_read_tokens: 50,
	cache_write_tokens: 0,
	...change,
});

const source = (
	change: Partial<db_api.RunTotalsSource>,
): db_api.RunTotalsSource => ({
	status: 'done',
	workflow_id: 'w1',
	agent_id: null,
	factory_id: null,
	thread_id: null,
	work_id: 'r1',
	work_started_at: new Date('2026-11-20T10:00:00Z'),
	finished_at: new Date('2026-11-20T10:05:00Z'),
	ended_long_ago: false,
	stored_final: null,
	rerun_of: null,
	model_id: 'gpt',
	workflow_version: 3,
	agent_version: null,
	factory_version: null,
	task_key: 'abc',
	task_title: 'Write the report',
	agents: [agent({}), agent({ agent_id: 'a2', model_cost: 0.05 })],
	usage: { cost: 0, tokens: 0 },
	sandboxes: [
		{
			run_id: 'r1',
			adapter: 'daytona',
			cpus: 1,
			memory_mb: null,
			seconds: 100,
			running: false,
		},
	],
	services: [{ run_id: 'r1', service: 'tavily', calls: 2 }],
	interventions: { answers: 1, stops: 0, reruns: 1 },
	...change,
});

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.read_prices).mockResolvedValue(prices);
});

test('a run’s totals add up its agents and price its sandbox time and calls', () => {
	const totals = run_totals('r1', source({}), prices);

	expect(totals).toMatchObject({
		run_id: 'r1',
		work_id: 'r1',
		workflow_id: 'w1',
		// What the work is compared across is carried through.
		model_id: 'gpt',
		workflow_version: 3,
		agent_version: null,
		task_key: 'abc',
		task_title: 'Write the report',
		status: 'done',
		final: true,
		turns: 4,
		work_ms: 8000,
		input_tokens: 200,
		cache_read_tokens: 100,
		sandbox_seconds: 100,
		service_calls: 2,
		// Calls to a service with no price set.
		service_cost: null,
		interventions: 2,
	});
	// Without a run_usage total, the turns added up.
	expect(totals.model_cost).toBeCloseTo(0.15, 10);
	// 100 s × 1 CPU × 0.0001
	expect(totals.sandbox_cost).toBeCloseTo(0.01, 10);

	// The worker's own total is preferred, as on the run's page.
	expect(
		run_totals(
			'r1',
			source({ usage: { cost: 0.2, tokens: 500 } }),
			prices,
		).model_cost,
	).toBe(0.2);
});

test('totals are final once the run has ended and its sandbox has stopped', () => {
	const running = [{ ...source({}).sandboxes[0]!, running: true }];

	const final = (change: Partial<db_api.RunTotalsSource>) =>
		run_totals('r1', source(change), prices).final;

	expect(final({ status: 'needs_input' })).toBe(false);
	expect(final({ status: 'running' })).toBe(false);
	expect(final({ status: 'failed' })).toBe(true);
	expect(final({ status: 'cancelled' })).toBe(true);
	// Its sandbox time is still adding up.
	expect(final({ sandboxes: running })).toBe(false);
	// An hour on, whatever its sandbox events say.
	expect(final({ sandboxes: running, ended_long_ago: true })).toBe(
		true,
	);
});

test('a run’s totals are written with its spend per agent', async () => {
	vi.mocked(db_api.read_run_totals_source).mockResolvedValue(
		source({}),
	);
	await record_run_totals(db, 'workspace', 'r1');

	expect(db_api.write_run_totals).toHaveBeenCalledWith(
		db,
		'workspace',
		expect.objectContaining({ run_id: 'r1', final: true }),
		source({}).agents,
	);
	expect(db_api.write_run_interventions).not.toHaveBeenCalled();
});

test('a final row keeps its costs: only how often a person stepped in is updated', async () => {
	vi.mocked(db_api.read_run_totals_source).mockResolvedValue(
		source({ stored_final: true }),
	);
	await record_run_totals(db, 'workspace', 'r1');

	expect(db_api.write_run_interventions).toHaveBeenCalledWith(
		db,
		'workspace',
		'r1',
		2,
	);
	expect(db_api.write_run_totals).not.toHaveBeenCalled();
	expect(db_api.read_prices).not.toHaveBeenCalled();
});

test('a run of a failed run again also updates the run that failed', async () => {
	vi.mocked(db_api.read_run_totals_source).mockImplementation(
		(_db, _workspace, run_id) =>
			Promise.resolve(
				run_id === 'r2'
					? source({ status: 'queued', rerun_of: 'r1' })
					: // The failed run names a rerun too; it is not followed.
						source({ stored_final: true, rerun_of: 'r0' }),
			),
	);
	await record_run_totals(db, 'workspace', 'r2');

	expect(
		vi
			.mocked(db_api.read_run_totals_source)
			.mock.calls.map((call) => call[2]),
	).toEqual(['r2', 'r1']);
	expect(db_api.write_run_interventions).toHaveBeenCalledWith(
		db,
		'workspace',
		'r1',
		2,
	);
});

test('a run that is not the workspace’s writes nothing', async () => {
	vi.mocked(db_api.read_run_totals_source).mockResolvedValue(null);
	await record_run_totals(db, 'workspace', 'r1');

	expect(db_api.write_run_totals).not.toHaveBeenCalled();
});

test('a sweep passes still-eligible rows once and reaches later runs', async () => {
	const runs = Array.from({ length: 201 }, (_, i) => ({
		workspace_id: 'one',
		run_id: String(i),
	}));

	vi.mocked(db_api.runs_needing_totals).mockImplementation(
		async (_db, limit) => runs.slice(0, limit),
	);
	vi.mocked(db_api.read_run_totals_source).mockResolvedValue(
		source({ status: 'running' }),
	);

	expect(await sweep_run_totals(db)).toBe(201);
	expect(
		vi
			.mocked(db_api.read_run_totals_source)
			.mock.calls.map((call) => call[2]),
	).toEqual(runs.map((run) => run.run_id));
});

test('the sweep writes what is missing and carries on past a run that fails', async () => {
	vi.mocked(db_api.runs_needing_totals).mockResolvedValue([
		{ run_id: 'r1', workspace_id: 'one' },
		{ run_id: 'r2', workspace_id: 'two' },
	]);
	vi.mocked(db_api.read_run_totals_source)
		.mockRejectedValueOnce(new Error('gone'))
		.mockResolvedValue(source({}));

	const logged = vi
		.spyOn(console, 'error')
		.mockImplementation(() => {});

	expect(await sweep_run_totals(db)).toBe(1);
	expect(logged).toHaveBeenCalledWith(
		'run r1: totals were not written: gone',
	);
	expect(db_api.write_run_totals).toHaveBeenCalledWith(
		db,
		'two',
		expect.objectContaining({ run_id: 'r2' }),
		expect.anything(),
	);
	logged.mockRestore();
});
