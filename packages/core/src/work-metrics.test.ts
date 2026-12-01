import * as db_api from '@werkerai/db';
import type {
	CostRow,
	CostSums,
	RoomMetrics,
	WorkMetrics,
} from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { get_cost_detail, get_cost_rows } from './cost-rollups.ts';
import {
	get_room_metrics,
	get_work_breakdown,
	get_work_metrics,
} from './work-metrics.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	read_work_metrics: vi.fn(),
	read_work_breakdown: vi.fn(),
	read_room_metrics: vi.fn(),
	read_cost_rows: vi.fn(),
	read_cost_detail: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as db_api.Db;

const id = '0b6f4c1e-52f7-4c3b-9a55-6f0f0f6d2a11';
const day = 86_400_000;

const metrics = (change: Partial<WorkMetrics>): WorkMetrics => ({
	...db_api.no_work,
	started: 10,
	finished: 10,
	done: 8,
	cost_total: 1,
	cost_typical: 0.1,
	cost_high: 0.3,
	cost_mean: 0.15,
	work_ms_typical: 20_000,
	work_ms_high: 60_000,
	interventions: 5,
	...change,
});

beforeEach(() => {
	vi.clearAllMocks();
});

test('metrics cover the range and the equal period before it, with how each moved', async () => {
	vi.mocked(db_api.read_work_metrics).mockResolvedValue({
		current: metrics({ cost_typical: 0.05 }),
		previous: metrics({}),
	});

	const summary = await get_work_metrics(
		db,
		'workspace',
		{ kind: 'workflow', id },
		'7d',
	);

	expect(summary).toMatchObject({ range: '7d', comparable: true });
	expect(summary.figures.cost.value).toBe(0.05);
	expect(summary.figures.cost.change).toBeCloseTo(-0.5, 10);
	expect(summary.figures.success).toEqual({ value: 0.8, change: 0 });

	// Seven days back, and seven before that.
	const [, , scope, before, since] = vi.mocked(
		db_api.read_work_metrics,
	).mock.calls[0]!;

	expect(scope).toEqual({ kind: 'workflow', id });
	expect(since.valueOf() - before.valueOf()).toBe(7 * day);
	expect(Date.now() - since.valueOf()).toBeGreaterThanOrEqual(
		7 * day,
	);
	expect(Date.now() - since.valueOf()).toBeLessThan(7 * day + 5_000);
});

test('an ID that is not one reads as no work, without asking the database', async () => {
	const summary = await get_work_metrics(
		db,
		'workspace',
		{ kind: 'factory', id: 'nope' },
		'30d',
	);

	expect(summary.current).toEqual(db_api.no_work);
	expect(summary.comparable).toBe(false);
	expect(summary.figures.cost).toEqual({ value: null, change: null });
	expect(
		await get_room_metrics(db, 'workspace', 'nope', '30d'),
	).toEqual([]);
	expect(
		await get_cost_detail(
			db,
			'workspace',
			{ kind: 'factory', id: 'nope' },
			'30d',
		),
	).toEqual({ rooms: [], agents: [], work: [] });
	expect(
		await get_work_breakdown(
			db,
			'workspace',
			{ kind: 'agent', id: 'nope' },
			'task',
			'30d',
		),
	).toEqual([]);
	expect(db_api.read_work_metrics).not.toHaveBeenCalled();
	expect(db_api.read_work_breakdown).not.toHaveBeenCalled();
	expect(db_api.read_room_metrics).not.toHaveBeenCalled();
	expect(db_api.read_cost_detail).not.toHaveBeenCalled();
});

const cost_row = (change: Partial<CostRow>): CostRow => ({
	kind: 'workflow',
	id,
	name: 'Report',
	work: 1,
	cost_typical: 0.1,
	model_cost: 0.1,
	sandbox_seconds: 0,
	sandbox_cost: 0,
	sandbox_complete: true,
	service_calls: 0,
	service_cost: 0,
	service_complete: true,
	total: 0.1,
	input_tokens: 0,
	output_tokens: 0,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	...change,
});

test('costs list workflows and factories together by cost, then agents by cost', async () => {
	const sums: CostSums = {
		model_cost: 6.3,
		sandbox_seconds: 0,
		sandbox_cost: 0,
		sandbox_complete: true,
		service_calls: 0,
		service_cost: 0,
		service_complete: true,
		total: 6.3,
	};

	vi.mocked(db_api.read_cost_rows).mockResolvedValue({
		workflows: [
			cost_row({ name: 'Small', total: 0.1 }),
			cost_row({ name: 'Large', total: 3 }),
		],
		factories: [
			cost_row({ kind: 'factory', name: 'Team', total: 1 }),
		],
		agents: [
			cost_row({ kind: 'agent', name: 'Cheap', total: 0.2 }),
			cost_row({ kind: 'agent', name: 'Dear', total: 2 }),
		],
		total: sums,
	});

	const costs = await get_cost_rows(db, 'workspace', '30d');

	expect(costs.rows.map((row) => row.name)).toEqual([
		'Large',
		'Team',
		'Small',
		'Dear',
		'Cheap',
	]);
	expect(costs.total).toBe(sums);
});

test('only a factory’s row holds rooms', async () => {
	const room: RoomMetrics = {
		...metrics({}),
		thread_id: id,
		subject: 'Briefings',
		archived: false,
		turns_typical: 3,
	};

	vi.mocked(db_api.read_cost_detail).mockResolvedValue({
		agents: [],
		work: [],
	});
	vi.mocked(db_api.read_room_metrics).mockResolvedValue([room]);

	expect(
		await get_cost_detail(
			db,
			'workspace',
			{ kind: 'factory', id },
			'30d',
		),
	).toEqual({ agents: [], work: [], rooms: [room] });
	expect(
		await get_cost_detail(
			db,
			'workspace',
			{ kind: 'workflow', id },
			'30d',
		),
	).toEqual({ agents: [], work: [], rooms: [] });
	expect(db_api.read_room_metrics).toHaveBeenCalledTimes(1);
});

test('a comparison reads the range, at most twenty groups', async () => {
	vi.mocked(db_api.read_work_breakdown).mockResolvedValue([]);
	await get_work_breakdown(
		db,
		'workspace',
		{ kind: 'agent', id },
		'version',
		'30d',
	);

	const [, workspace, scope, by, since, limit] = vi.mocked(
		db_api.read_work_breakdown,
	).mock.calls[0]!;

	expect([workspace, scope, by, limit]).toEqual([
		'workspace',
		{ kind: 'agent', id },
		'version',
		20,
	]);
	expect(Date.now() - since.valueOf()).toBeGreaterThanOrEqual(
		30 * day,
	);
	expect(Date.now() - since.valueOf()).toBeLessThan(30 * day + 5_000);
});
