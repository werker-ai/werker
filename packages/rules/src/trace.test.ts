import type { RunSpan } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	build_timeline,
	tool_rows,
	trace_metrics,
	trace_span_id,
	turn_rows,
} from './trace.ts';

const span = (change: Partial<RunSpan>): RunSpan => ({
	span_key: 'turn:1:0',
	conversation_id: '7',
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
	cache_read_tokens: 5,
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
	input_summary: 'Do it',
	output_summary: 'Looking.',
	...change,
});

const tool = (change: Partial<RunSpan>) =>
	span({
		kind: 'tool',
		model: null,
		input_tokens: 0,
		output_tokens: 0,
		cache_read_tokens: 0,
		cost_usd: 0,
		stop_reason: null,
		tool_name: 'code_mode',
		turn_key: 'turn:1:0',
		input_summary: 'await shell({command: "ls"})',
		output_summary: '3 files',
		...change,
	});

// A step: turn 1 (1 s) calls Code Mode (2 s, from 1 s), which ran the
// shell twice; turn 2 answers. Generation ran before it.
const spans: RunSpan[] = [
	span({
		conversation_id: '3',
		conversation_kind: 'generation',
		step_position: null,
		started_at: '2026-11-23T09:59:50.000Z',
		duration_ms: 4000,
		stop_reason: 'stop',
	}),
	span({}),
	tool({
		span_key: 'tool:a',
		seq: 1,
		tool_call_id: 'a',
		started_at: '2026-11-23T10:00:01.000Z',
		duration_ms: 2000,
	}),
	tool({
		span_key: 'nested:a:n1',
		seq: 1,
		tool_call_id: 'n1',
		parent_tool_call_id: 'a',
		tool_name: 'shell',
		started_at: '2026-11-23T10:00:01.000Z',
		duration_ms: 1200,
	}),
	tool({
		span_key: 'nested:a:n2',
		seq: 1,
		tool_call_id: 'n2',
		parent_tool_call_id: 'a',
		tool_name: 'shell',
		started_at: '2026-11-23T10:00:02.200Z',
		duration_ms: 300,
		is_error: true,
		error_text: 'exit 1',
	}),
	span({
		span_key: 'turn:5:0',
		seq: 2,
		turn_index: 1,
		started_at: '2026-11-23T10:00:03.500Z',
		duration_ms: 400,
		stop_reason: 'stop',
		input_summary: null,
		output_summary: 'There are 3 files.',
	}),
];

const names = (first: RunSpan) =>
	first.conversation_kind === 'generation'
		? 'Generation'
		: `Step ${(first.step_position ?? 0) + 1}`;

test('one run per conversation, turns with their model and tool calls', () => {
	const timeline = build_timeline(spans, names);

	expect(timeline.start_ts).toBe('2026-11-23T09:59:50.000Z');
	expect(timeline.runs.map((run) => run.name)).toEqual([
		'Generation',
		'Step 1',
	]);

	const step = timeline.runs[1]!;
	const [first, second] = step.children;

	expect(first?.name).toBe('Turn 1');
	expect(
		first?.children.map((child) => [child.kind, child.name]),
	).toEqual([
		['model', 'openai/gpt'],
		['tool', 'code_mode'],
	]);
	// The turn ends when its tool call does: 0 s to 3 s.
	expect(first?.duration_ms).toBe(3000);
	expect(second?.name).toBe('Turn 2');

	const code = first?.children[1];

	expect(code?.children.map((child) => child.name)).toEqual([
		'shell',
		'shell',
	]);
	expect(code?.children[1]).toMatchObject({
		error: true,
		error_text: 'exit 1',
	});
	expect(code?.detail).toBe('await shell({command: "ls"})');
	// From the trace's first span, 10 s earlier.
	expect(step.start_ms).toBe(10_000);
	expect(step.end_ms).toBe(13_900);
});

test('turn rows split model and tool time, as my-pi does', () => {
	const rows = turn_rows(spans).filter((row) =>
		row.key.startsWith('7/'),
	);

	expect(rows[0]).toMatchObject({
		duration_ms: 3000,
		provider_ms: 1000,
		tool_ms: 2000,
		tool_calls: 3,
		tool_errors: 1,
		cost_usd: 0.01,
	});
	expect(rows[1]).toMatchObject({
		duration_ms: 400,
		tool_ms: null,
		tool_calls: 0,
		stop_reason: 'stop',
	});
});

test('tool rows link to their span in the trace', () => {
	const rows = tool_rows(spans);

	expect(rows.map((row) => row.span_id)).toEqual([
		'7/tool:a',
		'7/nested:a:n1',
		'7/nested:a:n2',
	]);
	expect(rows[0]?.end_ts).toBe('2026-11-23T10:00:03.000Z');
	expect(trace_span_id(spans[1]!)).toBe('7/model:turn:1:0');
});

test('metrics add up the whole run', () => {
	const timeline = build_timeline(spans, names);

	expect(trace_metrics(spans, timeline)).toMatchObject({
		turns: 3,
		tool_calls: 3,
		tool_failures: 1,
		input_tokens: 300,
		total_tokens: 345,
		elapsed_ms: 13_900,
	});
});

test('no spans, no trace', () => {
	expect(build_timeline([], names)).toEqual({
		start_ts: null,
		end_ms: 0,
		runs: [],
	});
});
