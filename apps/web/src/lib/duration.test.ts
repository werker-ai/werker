import { expect, test } from 'vitest';
import {
	format_duration,
	parse_time,
	run_elapsed,
} from './duration.ts';

test('parses the timestamps Postgres prints', () => {
	expect(parse_time('2026-11-10 12:00:00.5+00')).toBe(
		Date.parse('2026-11-10T12:00:00.500Z'),
	);
	expect(parse_time('2026-11-10 12:00:00+05:30')).toBe(
		Date.parse('2026-11-10T06:30:00Z'),
	);
	expect(parse_time('2026-11-10T12:00:00Z')).toBe(
		Date.parse('2026-11-10T12:00:00Z'),
	);
});

test('formats spans to the second', () => {
	expect(format_duration(0)).toBe('0s');
	expect(format_duration(8_900)).toBe('8s');
	expect(format_duration(125_000)).toBe('2m 05s');
	expect(format_duration(3_780_000)).toBe('1h 03m');
	expect(format_duration(-5)).toBe('0s');
});

const started_at = '2026-11-10 12:00:00+00';
const now = Date.parse('2026-11-10T12:00:30Z');

test('a running run counts up to now', () => {
	expect(
		run_elapsed(
			{ status: 'running', started_at, finished_at: null },
			now,
		),
	).toBe(30_000);
});

test('an ended run counts to its end', () => {
	expect(
		run_elapsed(
			{
				status: 'done',
				started_at,
				finished_at: '2026-11-10 12:00:10+00',
			},
			now,
		),
	).toBe(10_000);
});

test('a queued or waiting run has no elapsed time', () => {
	expect(
		run_elapsed(
			{ status: 'queued', started_at: null, finished_at: null },
			now,
		),
	).toBeNull();
	expect(
		run_elapsed(
			{ status: 'needs_input', started_at, finished_at: null },
			now,
		),
	).toBeNull();
});
