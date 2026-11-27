import type { RunSummary } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	run_attention,
	run_notices,
	run_progress,
	run_title,
	toasts_here,
} from './feed.ts';

const run = (change: Partial<RunSummary> = {}): RunSummary => ({
	id: 'a',
	status: 'running',
	instructions: 'Summarise the tickets',
	attempts: 1,
	queued_at: '2026-11-10 12:00:00+00',
	started_at: '2026-11-10 12:00:01+00',
	finished_at: null,
	is_workflow: true,
	is_generating: false,
	workflow_id: null,
	workflow_name: null,
	agent_id: null,
	agent_name: null,
	steps_total: 0,
	steps_done: 0,
	...change,
});

test('a run is called by its saved definition, else its task', () => {
	expect(run_title(run({ workflow_name: 'Ticket report' }))).toBe(
		'Ticket report',
	);
	expect(run_title(run({ agent_name: 'Summariser' }))).toBe(
		'Summariser',
	);
	expect(run_title(run())).toBe('Summarise the tickets');
	expect(run_title(run({ instructions: 'x'.repeat(80) }))).toBe(
		`${'x'.repeat(59)}…`,
	);
});

test('counts working and waiting runs', () => {
	expect(
		run_attention([
			run({ id: 'a', status: 'queued' }),
			run({ id: 'b', status: 'running' }),
			run({ id: 'c', status: 'needs_input' }),
			run({ id: 'd', status: 'done' }),
			run({ id: 'e', status: 'cancelled' }),
		]),
	).toEqual({ active: 2, waiting: 1 });
});

test('the first read announces nothing', () => {
	expect(run_notices(undefined, [run({ status: 'done' })])).toEqual(
		[],
	);
});

test('announces runs that finished, failed or need input', () => {
	const before = [
		run({ id: 'a' }),
		run({ id: 'b' }),
		run({ id: 'c' }),
		run({ id: 'd' }),
	];

	const after = [
		run({ id: 'a', status: 'done' }),
		run({ id: 'b', status: 'failed' }),
		run({ id: 'c', status: 'needs_input' }),
		run({ id: 'd' }),
	];

	expect(
		run_notices(before, after).map(({ kind, run }) => [run.id, kind]),
	).toEqual([
		['a', 'done'],
		['b', 'failed'],
		['c', 'needs_input'],
	]);
});

test('does not announce stops, restarts or runs not seen before', () => {
	const before = [
		run({ id: 'a' }),
		run({ id: 'b', status: 'needs_input' }),
	];

	const after = [
		run({ id: 'a', status: 'cancelled' }),
		run({ id: 'b', status: 'queued' }),
		run({ id: 'new', status: 'done' }),
	];

	expect(run_notices(before, after)).toEqual([]);
});

test('progress is shown only while a workflow is under way', () => {
	expect(
		run_progress(run({ steps_total: 4, steps_done: 1 })),
	).toEqual({ done: 1, total: 4 });
	expect(
		run_progress(
			run({ status: 'needs_input', steps_total: 4, steps_done: 9 }),
		),
	).toEqual({ done: 4, total: 4 });
	expect(run_progress(run())).toBeNull();
	expect(
		run_progress(run({ steps_total: 1, steps_done: 0 })),
	).toBeNull();
	expect(
		run_progress(
			run({ status: 'done', steps_total: 4, steps_done: 4 }),
		),
	).toBeNull();
});

test('a turn in the room on screen is not toasted; one in another room is', () => {
	const turn = { id: 'run-1', thread_id: 'room-a' };
	const room = (id: string) => `/factories/f/threads/${id}`;

	expect(toasts_here(turn, room('room-a'))).toBe(false);
	expect(toasts_here(turn, room('room-b'))).toBe(true);
	expect(toasts_here(turn, '/factories/f')).toBe(true);
	expect(toasts_here(turn, '/runs/run-1')).toBe(false);
	expect(
		toasts_here({ id: 'run-2', thread_id: null }, '/new/run-2'),
	).toBe(false);
	expect(
		toasts_here({ id: 'run-2', thread_id: null }, room('room-a')),
	).toBe(true);
});
