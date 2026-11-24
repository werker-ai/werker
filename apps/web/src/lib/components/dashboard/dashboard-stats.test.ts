import type { RunOverview } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	activity_points,
	has_runs,
	saved_href,
	week_stats,
} from './dashboard-stats.ts';

const day = (
	date: string,
	change: Partial<RunOverview['days'][number]> = {},
): RunOverview['days'][number] => ({
	date,
	done: 0,
	failed: 0,
	stopped: 0,
	waiting: 0,
	active: 0,
	...change,
});

const nothing: RunOverview = {
	days: [day('2026-11-23'), day('2026-11-24')],
	week: { runs: 0, done: 0, failed: 0, median_seconds: null },
	saved: [],
};

const agent: RunOverview['saved'][number] = {
	kind: 'agent',
	id: 'agent-1',
	name: 'Analyst',
	run_count: 0,
	last_run_id: null,
	last_run_status: null,
	last_run_at: null,
};

test('the tiles count the week, with the success rate out of the runs that ended', () => {
	expect(
		week_stats({ runs: 12, done: 6, failed: 2, median_seconds: 125 }),
	).toEqual([
		{
			id: 'runs',
			label: 'Runs, last 7 days',
			value: '12',
			note: '',
		},
		{
			id: 'success_rate',
			label: 'Success rate',
			value: '75%',
			note: '6 of 8 finished runs',
		},
		{
			id: 'median',
			label: 'Median duration',
			value: '2m 05s',
			note: 'Of runs that finished',
		},
		{
			id: 'failed',
			label: 'Failed, last 7 days',
			value: '2',
			note: '',
		},
	]);
});

test('with no run ended there is no rate and no median, not 0%', () => {
	const stats = week_stats({
		runs: 3,
		done: 0,
		failed: 0,
		median_seconds: null,
	});

	expect(stats.map((stat) => stat.value)).toEqual([
		'3',
		'—',
		'—',
		'0',
	]);
	expect(stats[1]?.note).toBe('');
});

test('the success rate is rounded to a whole percent', () => {
	const [, rate] = week_stats({
		runs: 3,
		done: 2,
		failed: 1,
		median_seconds: 0,
	});

	expect(rate?.value).toBe('67%');
});

test('each day becomes a local date, keeping its counts', () => {
	const [point] = activity_points([
		day('2026-03-01', { done: 2, waiting: 1 }),
	]);

	expect(point?.date.getFullYear()).toBe(2026);
	expect(point?.date.getMonth()).toBe(2);
	expect(point?.date.getDate()).toBe(1);
	expect(point?.date.getHours()).toBe(0);
	expect(point).toMatchObject({
		done: 2,
		failed: 0,
		stopped: 0,
		waiting: 1,
		active: 0,
	});
});

test('there is something to show once anything ran or was saved', () => {
	expect(has_runs(nothing)).toBe(false);
	expect(
		has_runs({ ...nothing, week: { ...nothing.week, runs: 1 } }),
	).toBe(true);
	expect(has_runs({ ...nothing, saved: [agent] })).toBe(true);

	// A run older than the week still counts, however it stands.
	for (const key of [
		'done',
		'failed',
		'stopped',
		'waiting',
		'active',
	] as const)
		expect(
			has_runs({
				...nothing,
				days: [day('2026-11-12', { [key]: 1 }), day('2026-11-24')],
			}),
		).toBe(true);
});

test('a saved item links to its own page', () => {
	expect(saved_href(agent)).toBe('/agents/agent-1');
	expect(
		saved_href({ ...agent, kind: 'workflow', id: 'workflow-1' }),
	).toBe('/workflows/workflow-1');
});
