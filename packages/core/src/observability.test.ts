import * as db_api from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	get_cost_rollups,
	get_run_trace,
	set_prices,
} from './observability.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	read_spend: vi.fn(),
	read_prices: vi.fn(),
	write_prices: vi.fn(),
	list_run_spans: vi.fn(),
	load_run_workflow: vi.fn(),
	read_run_meters: vi.fn(),
	read_run_usage_total: vi.fn(),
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
	services: [{ service: 'tavily', per_call: 0.01 }],
};

const row = (change: Partial<db_api.RunSpend>): db_api.RunSpend => ({
	run_id: 'r1',
	agent_id: 'a1',
	agent_name: 'Writer',
	run_agent_id: null,
	workflow_id: 'w1',
	workflow_name: 'Report',
	factory_id: null,
	factory_name: null,
	model_cost: 0.1,
	turns: 2,
	...change,
});

beforeEach(() => {
	vi.mocked(db_api.read_prices).mockResolvedValue(prices);
});

test('cost rolls up per agent, workflow and factory', async () => {
	vi.mocked(db_api.read_spend).mockResolvedValue({
		runs: [
			// A workflow run: two steps as two agents.
			row({}),
			row({
				agent_id: 'a2',
				agent_name: 'Checker',
				model_cost: 0.05,
			}),
			// A factory member's turn: one agent, its own run.
			row({
				run_id: 'r2',
				agent_id: 'a2',
				agent_name: 'Checker',
				run_agent_id: 'a2',
				workflow_id: null,
				workflow_name: null,
				factory_id: 'f1',
				factory_name: 'Team',
				model_cost: 0.2,
				turns: 3,
			}),
		],
		sandboxes: [
			{
				run_id: 'r1',
				adapter: 'daytona',
				cpus: 1,
				memory_mb: null,
				seconds: 100,
			},
		],
		services: [
			{ run_id: 'r1', service: 'tavily', calls: 2 },
			{ run_id: 'r2', service: 'tavily', calls: 1 },
		],
		interventions: [
			{ run_id: 'r1', answers: 2, stops: 0, reruns: 1 },
			{ run_id: 'r2', answers: 0, stops: 1, reruns: 0 },
			// A run that spent nothing in the range belongs to no group.
			{ run_id: 'r9', answers: 5, stops: 0, reruns: 0 },
		],
	});

	const rollups = await get_cost_rollups(db, 'tenant', '7d');

	const [workflow] = rollups.workflows;

	expect(workflow).toMatchObject({
		id: 'w1',
		name: 'Report',
		runs: 1,
		turns: 4,
		sandbox_seconds: 100,
		service_calls: 2,
		complete: true,
		interventions: 3,
		interventions_per_run: 3,
	});
	// 0.15 model + 100 s × 1 CPU × 0.0001 + 2 × 0.01
	expect(workflow?.total).toBeCloseTo(0.15 + 0.01 + 0.02, 10);

	expect(rollups.factories).toEqual([
		expect.objectContaining({
			id: 'f1',
			runs: 1,
			service_calls: 1,
			interventions: 1,
			interventions_per_run: 1,
		}),
	]);

	// The checker ran in both; only its own run's calls count for it.
	const checker = rollups.agents.find((agent) => agent.id === 'a2');

	expect(checker).toMatchObject({
		runs: 2,
		turns: 5,
		sandbox_seconds: 0,
		service_calls: 1,
		// Only r2 is its own run: one stop over one run.
		interventions: 1,
		interventions_per_run: 1,
	});
	expect(checker?.model_cost).toBeCloseTo(0.25, 10);

	// The writer only took part in a workflow's run: none are its own.
	expect(
		rollups.agents.find((agent) => agent.id === 'a1'),
	).toMatchObject({ interventions: 0, interventions_per_run: null });

	expect(rollups.total).toMatchObject({
		sandbox_seconds: 100,
		service_calls: 3,
	});
	expect(rollups.total.total).toBeCloseTo(0.35 + 0.01 + 0.03, 10);
});

test('a run trace names its steps and prefers the run_usage total', async () => {
	const span = {
		span_key: 'turn:1:0',
		conversation_id: '7',
		conversation_kind: 'step' as const,
		step_resume: 0,
		step_position: 0,
		seq: 0,
		turn_index: 0,
		kind: 'turn' as const,
		started_at: '2026-11-23T10:00:00.000Z',
		duration_ms: 1000,
		model: 'openai/gpt',
		response_model: null,
		input_tokens: 100,
		output_tokens: 10,
		cache_read_tokens: 0,
		cache_write_tokens: 0,
		cost_usd: 0.01,
		stop_reason: 'stop',
		tool_name: null,
		tool_call_id: null,
		parent_tool_call_id: null,
		turn_key: null,
		is_error: false,
		error_text: null,
		exit_code: null,
		input_summary: 'Count the files.',
		output_summary: '3',
	};

	vi.mocked(db_api.list_run_spans).mockResolvedValue([span]);
	vi.mocked(db_api.load_run_workflow).mockResolvedValue({
		steps: [{ name: 'Count', instructions: 'Count.' }],
	});
	vi.mocked(db_api.read_run_meters).mockResolvedValue({
		sandboxes: [],
		services: [{ run_id: 'r', service: 'github', calls: 4 }],
	});
	vi.mocked(db_api.read_run_usage_total).mockResolvedValue({
		cost: 0.012,
		tokens: 110,
	});

	const trace = await get_run_trace(
		db,
		'tenant',
		'00000000-0000-4000-8000-000000000001',
	);

	expect(trace?.timeline.runs[0]?.name).toBe('1. Count');
	expect(trace?.prompt).toBe('Count the files.');
	expect(trace?.cost).toMatchObject({
		model_cost: 0.012,
		service_calls: 4,
		service_cost: null,
		total: 0.012,
		complete: false,
	});
	expect(trace?.services).toEqual([
		{ service: 'github', calls: 4, cost: null },
	]);
	expect(await get_run_trace(db, 'tenant', 'not-an-id')).toBeNull();
});

test('prices must be numbers of 0 or more, one per service', async () => {
	await expect(
		set_prices(db, {
			sandboxes: [],
			services: [{ service: 'tavily', per_call: -1 }],
		}),
	).rejects.toThrow(TypeError);
	await expect(
		set_prices(db, {
			sandboxes: [],
			services: [
				{ service: 'tavily', per_call: 1 },
				{ service: ' tavily ', per_call: 2 },
			],
		}),
	).rejects.toThrow(/one price/);

	await set_prices(db, {
		sandboxes: [],
		services: [{ service: ' tavily ', per_call: 0.01 }],
	});
	expect(db_api.write_prices).toHaveBeenCalledWith(db, {
		sandboxes: [],
		services: [{ service: 'tavily', per_call: 0.01 }],
	});
});

test('rollups skip rows with no agent, workflow or factory, name the unnamed by ID, and sort by cost then turns', async () => {
	vi.mocked(db_api.read_spend).mockResolvedValue({
		runs: [
			// A run with nothing to group it by still counts in the total.
			row({
				run_id: 'r0',
				agent_id: null,
				agent_name: null,
				workflow_id: null,
				workflow_name: null,
				model_cost: 1,
			}),
			row({
				run_id: 'r1',
				agent_id: 'agent-with-a-long-id',
				agent_name: null,
				workflow_id: 'cheap',
				workflow_name: 'Cheap',
				model_cost: 0.1,
				turns: 9,
			}),
			row({
				run_id: 'r2',
				agent_id: 'a2',
				workflow_id: 'costly',
				workflow_name: 'Costly',
				model_cost: 0.5,
				turns: 1,
			}),
			row({
				run_id: 'r3',
				agent_id: 'a3',
				workflow_id: 'cheap-too',
				workflow_name: 'Cheap too',
				model_cost: 0.1,
				turns: 12,
			}),
			// The same run again, as a second step of the same agent.
			row({
				run_id: 'r3',
				agent_id: 'a3',
				workflow_id: 'cheap-too',
				workflow_name: 'Renamed later',
				model_cost: 0,
				turns: 0,
			}),
		],
		sandboxes: [],
		services: [{ run_id: 'r0', service: 'tavily', calls: 1 }],
		interventions: [],
	});

	const rollups = await get_cost_rollups(db, 'tenant', '7d');

	expect(
		rollups.workflows.map((workflow) => [
			workflow.id,
			workflow.name,
			workflow.runs,
			workflow.turns,
		]),
	).toEqual([
		['costly', 'Costly', 1, 1],
		['cheap-too', 'Cheap too', 1, 12],
		['cheap', 'Cheap', 1, 9],
	]);
	expect(
		rollups.agents.map((agent) => [agent.id, agent.name]),
	).toEqual([
		['a2', 'Writer'],
		['a3', 'Writer'],
		['agent-with-a-long-id', 'agent-wi'],
	]);
	expect(rollups.factories).toEqual([]);
	expect(rollups.total).toMatchObject({
		// Summed in the order of the rows.
		model_cost: 0 + 1 + 0.1 + 0.5 + 0.1 + 0,
		service_calls: 1,
	});
	expect(rollups.total.total).toBeCloseTo(1.71, 10);
	expect(db_api.read_spend).toHaveBeenCalledWith(
		db,
		'tenant',
		expect.any(Date),
	);
});
