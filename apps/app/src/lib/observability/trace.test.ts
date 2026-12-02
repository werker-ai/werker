import type { TimelineSpan } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	duration,
	fill_days,
	money,
	number_crunch,
} from './format.ts';
import {
	bar_position,
	failed_spans,
	find_span,
	is_open,
	run_of,
	trace_rows,
} from './trace.ts';

const span = (
	id: string,
	change: Partial<TimelineSpan> = {},
): TimelineSpan => ({
	id,
	kind: 'tool',
	name: id,
	detail: null,
	start_ts: '2026-11-23T10:00:00.000Z',
	start_ms: 0,
	end_ms: 100,
	duration_ms: 100,
	open: false,
	error: false,
	error_text: null,
	exit_code: null,
	lane: 0,
	input_tokens: null,
	output_tokens: null,
	cache_read_tokens: null,
	cost_usd: null,
	children: [],
	...change,
});

const failing = span('nested', {
	error: true,
	start_ms: 50,
	end_ms: 75,
});

const tool = span('tool', { children: [failing] });
const model = span('model', { kind: 'model' });
const turn = span('turn', { kind: 'turn', children: [model, tool] });

const run = span('run', {
	kind: 'run',
	end_ms: 200,
	children: [turn],
});

test('failures-only keeps each failure with the turn it happened in', () => {
	expect(trace_rows(run).map((row) => row.span.id)).toEqual([
		'turn',
		'model',
		'tool',
		'nested',
	]);
	expect(
		trace_rows(run, true).map((row) => [row.span.id, row.depth]),
	).toEqual([
		['turn', 0],
		['tool', 1],
		['nested', 2],
	]);
	expect(failed_spans([run]).map((item) => item.id)).toEqual([
		'nested',
	]);
});

test('a span is found, with its run, and placed on the run’s axis', () => {
	expect(find_span([run], 'nested')).toBe(failing);
	expect(run_of([run], 'nested')).toBe(run);
	expect(bar_position(failing, run)).toEqual({
		left: 25,
		width: 12.5,
	});
});

test('a step left alone is open only while it is the latest or holds the selected span', () => {
	const runs = ['latest', 'second', 'third', 'oldest'].map((id) =>
		span(id, { kind: 'run' }),
	);

	const untouched = {
		overrides: new Map<string, boolean>(),
		all_open: null,
		runs,
		selected_run_id: null,
	};

	// The latest step, and no other.
	expect(runs.map((item) => is_open(item, untouched))).toEqual([
		true,
		false,
		false,
		false,
	]);
	// The step holding the selected span.
	expect(
		is_open(runs[2]!, { ...untouched, selected_run_id: 'third' }),
	).toBe(true);
	// A finished step with a failure closes like any other.
	expect(is_open(run, { ...untouched, runs: [...runs, run] })).toBe(
		false,
	);
	// A few steps close too, once a later one starts.
	expect(
		runs
			.slice(1)
			.map((item) =>
				is_open(item, { ...untouched, runs: runs.slice(1) }),
			),
	).toEqual([true, false, false]);
});

test('expand all or collapse all wins over the default, and the reader’s own choice wins over both', () => {
	const runs = ['latest', 'second', 'third', 'oldest'].map((id) =>
		span(id, { kind: 'run' }),
	);

	const state = {
		overrides: new Map<string, boolean>(),
		all_open: null,
		runs,
		selected_run_id: null,
	};

	expect(is_open(runs[0]!, { ...state, all_open: false })).toBe(
		false,
	);
	expect(is_open(runs[3]!, { ...state, all_open: true })).toBe(true);
	expect(
		is_open(runs[3]!, {
			...state,
			all_open: true,
			overrides: new Map([['oldest', false]]),
		}),
	).toBe(false);
	expect(
		is_open(runs[3]!, {
			...state,
			all_open: false,
			overrides: new Map([['oldest', true]]),
		}),
	).toBe(true);
});

test('numbers read as in the ported views', () => {
	expect(money(0.004)).toBe('$0.0040');
	expect(money(0.00001)).toBe('<$0.0001');
	expect(money(1.5)).toBe('$1.50');
	expect(duration(1500)).toBe('1.5s');
	expect(duration(null)).toBe('—');
	expect(number_crunch(12_300)).toBe('12.3k');
	expect(
		fill_days(
			[{ day: '2020-01-02', n: 1 }],
			'2020-01-01T12:00:00',
			(day) => ({
				day,
				n: 0,
			}),
		).slice(0, 3),
	).toEqual([
		{ day: '2020-01-01', n: 0 },
		{ day: '2020-01-02', n: 1 },
		{ day: '2020-01-03', n: 0 },
	]);
});
