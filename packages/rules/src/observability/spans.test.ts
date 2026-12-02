import type { RunSpan } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { model_totals, span_totals, step_totals } from './spans.ts';

const span = (change: Partial<RunSpan>): RunSpan => ({
	span_key: 'turn:1:0',
	conversation_id: 'c1',
	conversation_kind: 'step',
	step_resume: 0,
	step_position: 0,
	seq: 0,
	turn_index: 0,
	kind: 'turn',
	started_at: '2026-11-23T10:00:00.000Z',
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

const tool = (change: Partial<RunSpan>) =>
	span({
		kind: 'tool',
		model: null,
		input_tokens: 0,
		output_tokens: 0,
		cost_usd: 0,
		tool_name: 'code_mode',
		...change,
	});

test('tool time counts top-level calls, not the calls they made', () => {
	const totals = span_totals([
		span({}),
		tool({ span_key: 'tool:a', duration_ms: 500 }),
		tool({
			span_key: 'nested:a:b',
			duration_ms: 400,
			parent_tool_call_id: 'a',
			is_error: true,
		}),
	]);

	expect(totals).toMatchObject({
		turns: 1,
		tool_calls: 2,
		errors: 1,
		model_ms: 1000,
		tool_ms: 500,
		input_tokens: 100,
		cost_usd: 0.01,
	});
});

test('steps come in run order with generation first', () => {
	const steps = step_totals([
		span({ step_position: 1, cost_usd: 0.02 }),
		span({ step_position: 0 }),
		span({ step_position: 0 }),
		span({
			conversation_kind: 'generation',
			step_position: null,
			cost_usd: 0.5,
		}),
	]);

	expect(
		steps.map((step) => [
			step.conversation_kind,
			step.step_position,
			step.turns,
		]),
	).toEqual([
		['generation', null, 1],
		['step', 0, 2],
		['step', 1, 1],
	]);
	expect(steps[2]!.cost_usd).toBeCloseTo(0.02);
});

test('models are grouped and most spent comes first', () => {
	const models = model_totals([
		span({ model: 'a/cheap', cost_usd: 0.001 }),
		span({ model: 'b/dear', cost_usd: 0.1 }),
		span({ model: 'b/dear', cost_usd: 0.1 }),
		tool({}),
	]);

	expect(models.map((model) => [model.model, model.turns])).toEqual([
		['b/dear', 2],
		['a/cheap', 1],
	]);
});
