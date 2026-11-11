import type { UsageState } from '@earendil-works/pi-durable';
import { expect, test } from 'vitest';
import { usage_rows } from './usage.ts';

test('one row per model, with its tokens and cost', () => {
	const state = {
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
	} as unknown as UsageState;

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
