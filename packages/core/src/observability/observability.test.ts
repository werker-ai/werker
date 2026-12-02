import * as db_api from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import { get_run_trace, set_prices } from './observability.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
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

beforeEach(() => {
	vi.mocked(db_api.read_prices).mockResolvedValue(prices);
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
		'workspace',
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
	expect(
		await get_run_trace(db, 'workspace', 'not-an-id'),
	).toBeNull();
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
