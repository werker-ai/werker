import type { PriceList, SandboxUsage } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	cost_parts,
	model_cost_unknown,
	sandbox_cost,
	service_cost,
} from './costs.ts';

const prices: PriceList = {
	sandboxes: [
		{ adapter: 'daytona', cpu_second: 0.00001, gib_second: 0.000004 },
		{
			adapter: 'docker-gvisor',
			cpu_second: 0.00002,
			gib_second: null,
		},
	],
	services: [{ service: 'tavily', per_call: 0.008 }],
};

const usage = (change: Partial<SandboxUsage>): SandboxUsage => ({
	run_id: 'run',
	adapter: 'daytona',
	cpus: 2,
	memory_mb: 4096,
	seconds: 100,
	...change,
});

test('sandbox time is seconds × (CPUs × CPU price + GiB × GiB price)', () => {
	// 100 s × (2 × 0.00001 + 4 × 0.000004) = 0.0036
	expect(sandbox_cost(usage({}), prices)).toBeCloseTo(0.0036, 10);
});

test('Docker Cloud prices requested limits and recorded tiers at the provisioned size', () => {
	const prices = {
		sandboxes: [
			{
				adapter: 'docker-cloud' as const,
				cpu_second: 1,
				gib_second: 2,
			},
		],
		services: [],
	};

	for (const size of [
		{ cpus: 3, memory_mb: 512 },
		{ cpus: 4, memory_mb: 8192 },
	]) {
		expect(
			sandbox_cost(
				usage({ adapter: 'docker-cloud', ...size }),
				prices,
			),
		).toBe(100 * (4 + 8 * 2));
	}
});

test('a size not recorded falls back to the provider default', () => {
	// Daytona's default 1 CPU and 1 GiB: 100 × (0.00001 + 0.000004).
	expect(
		sandbox_cost(usage({ cpus: null, memory_mb: null }), prices),
	).toBeCloseTo(0.0014, 10);
});

test('no default and no recorded size gives no price, not a guess', () => {
	expect(
		sandbox_cost(
			usage({ adapter: 'docker-gvisor', cpus: null }),
			prices,
		),
	).toBeNull();
	// The memory price is not set there, so memory is not needed.
	expect(
		sandbox_cost(
			usage({ adapter: 'docker-gvisor', cpus: 1, memory_mb: null }),
			prices,
		),
	).toBeCloseTo(0.002, 10);
});

test('an adapter without a price has no cost', () => {
	expect(
		sandbox_cost(usage({}), { sandboxes: [], services: [] }),
	).toBeNull();
	expect(sandbox_cost(usage({ adapter: null }), prices)).toBeNull();
});

test('service calls are calls × price, and null without a price', () => {
	expect(
		service_cost({ service: 'tavily', calls: 5 }, prices),
	).toBeCloseTo(0.04, 10);
	expect(
		service_cost({ service: 'github', calls: 5 }, prices),
	).toBeNull();
});

test('the three parts add up, and an unpriced part is left out', () => {
	const priced = cost_parts(
		0.5,
		[usage({})],
		[{ service: 'tavily', calls: 5 }],
		prices,
	);

	expect(priced.sandbox_seconds).toBe(100);
	expect(priced.service_calls).toBe(5);
	expect(priced.total).toBeCloseTo(0.5 + 0.0036 + 0.04, 10);
	expect(priced.complete).toBe(true);

	const unpriced = cost_parts(
		0.5,
		[usage({})],
		[{ service: 'github', calls: 2 }],
		{ sandboxes: [], services: [] },
	);

	expect(unpriced).toEqual({
		model_cost: 0.5,
		sandbox_seconds: 100,
		sandbox_cost: null,
		service_calls: 2,
		service_cost: null,
		total: 0.5,
		complete: false,
	});
});

test('no sandbox and no calls is complete at the model cost', () => {
	expect(
		cost_parts(0.25, [], [], { sandboxes: [], services: [] }),
	).toEqual({
		model_cost: 0.25,
		sandbox_seconds: 0,
		sandbox_cost: 0,
		service_calls: 0,
		service_cost: 0,
		total: 0.25,
		complete: true,
	});
});

test('a model with tokens and no catalog price has an unknown cost, not a free one', () => {
	expect(
		model_cost_unknown({
			input_tokens: 900,
			output_tokens: 4,
			cost: 0,
		}),
	).toBe(true);
	expect(
		model_cost_unknown({
			input_tokens: 900,
			output_tokens: 4,
			cost: 0.01,
		}),
	).toBe(false);
	expect(
		model_cost_unknown({
			input_tokens: 0,
			output_tokens: 0,
			cost: 0,
		}),
	).toBe(false);
});
