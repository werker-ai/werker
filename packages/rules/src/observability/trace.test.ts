import type { RunSpan } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	build_timeline,
	span_text,
	tool_rows,
	trace_metrics,
	trace_span_id,
	trace_span_key,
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
	// Creating the work is marked so it is not counted as a step.
	expect(timeline.runs.map((run) => run.generation)).toEqual([
		true,
		false,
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

test('a turn and its model call carry every field', () => {
	const timeline = build_timeline([spans[1]!], names);

	const model = {
		id: '7/model:turn:1:0',
		kind: 'model',
		name: 'openai/gpt',
		detail: 'toolUse',
		start_ts: '2026-11-23T10:00:00.000Z',
		start_ms: 0,
		end_ms: 1000,
		duration_ms: 1000,
		open: false,
		error: false,
		error_text: null,
		exit_code: null,
		lane: 0,
		input_tokens: 100,
		output_tokens: 10,
		cache_read_tokens: 5,
		cost_usd: 0.01,
		children: [],
		requested_model: 'openai/gpt',
		response_model: undefined,
	};

	expect(timeline).toEqual({
		start_ts: '2026-11-23T10:00:00.000Z',
		end_ms: 1000,
		runs: [
			{
				id: 'run:7',
				kind: 'run',
				name: 'Step 1',
				detail: null,
				start_ts: '2026-11-23T10:00:00.000Z',
				start_ms: 0,
				end_ms: 1000,
				duration_ms: 1000,
				open: false,
				interrupted: false,
				generation: false,
				error: false,
				error_text: null,
				exit_code: null,
				lane: 0,
				input_tokens: null,
				output_tokens: null,
				cache_read_tokens: null,
				cost_usd: null,
				children: [
					{
						...model,
						id: '7/turn:1:0',
						kind: 'turn',
						name: 'Turn 1',
						detail: null,
						interrupted: false,
						input_tokens: null,
						output_tokens: null,
						cache_read_tokens: null,
						cost_usd: null,
						children: [model],
					},
				],
			},
		],
	});
});

test('a tool call carries its input and output, and a nameless one is a tool', () => {
	const timeline = build_timeline(
		[
			spans[1]!,
			tool({
				span_key: 'tool:a',
				seq: 1,
				tool_name: null,
				started_at: '2026-11-23T10:00:01.000Z',
				duration_ms: null,
				is_error: true,
				error_text: 'exit 2',
				exit_code: 2,
				input_summary: `  ls\n\t-la ${'x'.repeat(200)}`,
				output_summary: null,
			}),
		],
		names,
	);

	expect(timeline.runs[0]?.children[0]?.children[1]).toEqual({
		// Without a call ID the span's key stands in.
		id: '7/tool:a',
		kind: 'tool',
		name: 'tool',
		detail: `ls -la ${'x'.repeat(153)}…`,
		start_ts: '2026-11-23T10:00:01.000Z',
		start_ms: 1000,
		end_ms: 1000,
		duration_ms: 0,
		open: true,
		error: true,
		error_text: 'exit 2',
		exit_code: 2,
		lane: 0,
		input_tokens: null,
		output_tokens: null,
		cache_read_tokens: null,
		cost_usd: null,
		children: [],
	});
});

test('a model call names the model that answered, fails on an error stop and says when its text was cut', () => {
	const model_of = (change: Partial<RunSpan>) =>
		build_timeline([span(change)], names).runs[0]?.children[0];

	const answered = model_of({
		response_model: 'gpt-2026',
		stop_reason: 'error',
		error_text: 'overloaded',
		// A turn's is_error is not what marks its model call failed.
		is_error: false,
		output_summary: 'x'.repeat(16_001),
	});

	expect(answered?.children[0]).toMatchObject({
		name: 'openai/gpt → gpt-2026',
		requested_model: 'openai/gpt',
		response_model: 'gpt-2026',
		error: true,
		error_text: 'overloaded',
	});
	// The failure is the model call's, not the turn's.
	expect(answered).toMatchObject({ error: false, error_text: null });

	const unnamed = model_of({
		model: null,
		is_error: true,
		output_summary: null,
		duration_ms: null,
	});

	expect(unnamed?.children[0]).toMatchObject({
		name: 'Model call',
		requested_model: undefined,
		error: false,
		open: true,
		duration_ms: 0,
	});

	const stopped = build_timeline(
		[span({ stop_reason: 'aborted' })],
		names,
	).runs[0];

	expect(stopped?.interrupted).toBe(true);
	expect(stopped?.children[0]?.interrupted).toBe(true);
	expect(
		stopped?.children[0]?.children[0]?.interrupted,
	).toBeUndefined();
});

test('overlapping tool calls of one turn go on separate rows, and a call of no known turn is left out', () => {
	const call = (id: string, at_s: number, ms: number, change = {}) =>
		tool({
			span_key: `tool:${id}`,
			seq: 1,
			tool_call_id: id,
			started_at: `2026-11-23T10:00:0${at_s}.000Z`,
			duration_ms: ms,
			...change,
		});

	const timeline = build_timeline(
		[
			spans[1]!,
			call('b', 2, 2000),
			call('a', 1, 2000),
			call('c', 3, 500),
			call('lost', 1, 9000, { turn_key: 'turn:9:0' }),
			call('orphan', 1, 9000, { parent_tool_call_id: 'nobody' }),
		],
		names,
	);

	const [turn] = timeline.runs[0]!.children;

	expect(
		turn?.children.map((child) => [child.name, child.id, child.lane]),
	).toEqual([
		['openai/gpt', '7/model:turn:1:0', 0],
		['code_mode', '7/tool:b', 1],
		['code_mode', '7/tool:a', 0],
		['code_mode', '7/tool:c', 0],
	]);
	// The turn lasts until its last call ends: b, at 4 s.
	expect(turn).toMatchObject({ end_ms: 4000, duration_ms: 4000 });
	expect(timeline.end_ms).toBe(4000);
});

test('runs are in the order they started, each timed from the first span of the trace', () => {
	const timeline = build_timeline(
		[
			span({ conversation_id: '9', seq: 5 }),
			span({
				conversation_id: '9',
				span_key: 'turn:0:0',
				seq: 4,
				started_at: '2026-11-23T09:59:58.000Z',
			}),
			spans[0]!,
		],
		(first) => `${first.conversation_id}:${first.span_key}`,
	);

	expect(
		timeline.runs.map((run) => [
			run.id,
			run.name,
			run.start_ts,
			run.start_ms,
			run.end_ms,
			run.duration_ms,
			run.children.map((turn) => turn.name),
		]),
	).toEqual([
		[
			'run:3',
			'3:turn:1:0',
			'2026-11-23T09:59:50.000Z',
			0,
			4000,
			4000,
			['Turn 1'],
		],
		[
			'run:9',
			'9:turn:0:0',
			'2026-11-23T09:59:58.000Z',
			8000,
			11_000,
			3000,
			['Turn 1', 'Turn 2'],
		],
	]);
	expect(timeline.end_ms).toBe(11_000);
});

test('a span ID leads back to the stored span it was built from, except a call a tool made', () => {
	const stored = [
		span({ conversation_id: 'step/7', span_key: 'turn:1:0' }),
		tool({ conversation_id: '7', span_key: 'tool:call_1' }),
	];

	for (const item of stored)
		expect(trace_span_key(trace_span_id(item))).toEqual({
			conversation_id: item.conversation_id,
			span_key: item.span_key,
			kind: item.kind,
		});

	expect(trace_span_key('7/nested:call_1:0')).toBeNull();
	expect(trace_span_key('run:7')).toBeNull();
});

test('a model call says its response and whether it was cut; a tool call its input and output', () => {
	expect(span_text(span({ output_summary: 'Looking.' }))).toEqual({
		response_text: 'Looking.',
		response_text_truncated: false,
	});
	expect(
		span_text(span({ output_summary: 'x'.repeat(16_001) })),
	).toEqual(
		expect.objectContaining({ response_text_truncated: true }),
	);
	expect(span_text(span({ output_summary: null }))).toEqual({
		response_text: '',
		response_text_truncated: false,
	});
	expect(
		span_text(
			tool({ input_summary: 'ls -la', output_summary: null }),
		),
	).toEqual({ input_text: 'ls -la', output_text: null });
});
