import { expect, test } from 'vitest';
import { cost_parts, model_name } from './usage-costs.ts';

const model = (name: string, cost: number) => ({
	model: name,
	runs: 1,
	input_tokens: 0,
	output_tokens: 0,
	cache_read_tokens: 0,
	cost,
});

test('the models that cost most get a series each, the rest one together', () => {
	const parts = cost_parts(
		{
			models: [
				model('openai/gpt-5', 3),
				model('anthropic/sonnet', 2),
				model('groq/llama', 1),
				model('local/free', 0),
			],
			day_costs: [
				{ date: '2026-12-01', model: 'openai/gpt-5', cost: 1 },
				{ date: '2026-12-01', model: 'groq/llama', cost: 0.25 },
				{ date: '2026-12-02', model: 'anthropic/sonnet', cost: 2 },
				{ date: '2026-12-02', model: 'groq/llama', cost: 0.75 },
			],
		},
		'Other',
		2,
	);

	expect(parts.labels).toEqual(['gpt-5', 'sonnet', 'Other']);
	expect(parts.by_day.get('2026-12-01')).toEqual([1, 0, 0.25]);
	expect(parts.by_day.get('2026-12-02')).toEqual([0, 2, 0.75]);
});

test('no other series when every model that cost anything has one', () => {
	const parts = cost_parts(
		{
			models: [model('openai/gpt-5', 1)],
			day_costs: [
				{ date: '2026-12-01', model: 'openai/gpt-5', cost: 1 },
			],
		},
		'Other',
	);

	expect(parts.labels).toEqual(['gpt-5']);
});

test('a model is named without its provider path', () => {
	expect(
		model_name('fireworks/accounts/fireworks/models/deepseek'),
	).toBe('deepseek');
	expect(model_name('plain')).toBe('plain');
});
