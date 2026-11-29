import type { UsageState } from '@earendil-works/pi-durable';
import { expect, test } from 'vitest';
import { tool_usage, usage_rows } from './usage.ts';

test('one row per model, with its tokens and cost', () => {
	const state: UsageState = {
		models: {
			'openai/gpt-5.6-luna': {
				input: 1200,
				output: 300,
				cacheRead: 400,
				cacheWrite: 0,
				totalTokens: 1900,
				cost: {
					input: 0.001,
					output: 0.002,
					cacheRead: 0.0001,
					cacheWrite: 0,
					total: 0.0031,
				},
			},
		},
		tools: {},
	};

	expect(usage_rows(state)).toEqual([
		{
			model: 'openai/gpt-5.6-luna',
			input_tokens: 1200,
			output_tokens: 300,
			cache_read_tokens: 400,
			cache_write_tokens: 0,
			cost: 0.0031,
		},
	]);
});

test('a run that called no model has no rows', () => {
	expect(usage_rows({ models: {}, tools: {} })).toEqual([]);
});

test("a bound capability's spend is put on its model, and other tools' left out", () => {
	const spent = (input: number, total: number) => ({
		input,
		output: 2,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: input + 2,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total },
	});

	const state: UsageState = {
		models: { 'typesafe/jev-latest': spent(10, 0.5) },
		tools: { classify: spent(100, 0), other: spent(7, 1) },
	};

	expect(
		usage_rows(state, { classify: 'typesafe/jev-latest' }),
	).toEqual([
		{
			model: 'typesafe/jev-latest',
			input_tokens: 110,
			output_tokens: 4,
			cache_read_tokens: 0,
			cache_write_tokens: 0,
			cost: 0.5,
		},
	]);
});

test("a capability call's totals in Pi's shape, the whole cost on total", () => {
	expect(
		tool_usage({
			input_tokens: 40,
			output_tokens: 2,
			cost_usd: 0.01,
		}),
	).toMatchObject({
		input: 40,
		output: 2,
		totalTokens: 42,
		cost: { total: 0.01 },
	});
});
