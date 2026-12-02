import type { WorkMetrics } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	enough_work,
	metric_change,
	pass_rate,
	rate_change,
	stepped_in_rate,
	success_rate,
	work_figures,
} from './work-metrics.ts';

const metrics = (change: Partial<WorkMetrics>): WorkMetrics => ({
	started: 10,
	finished: 10,
	done: 8,
	scored: 4,
	passed: 3,
	cost_total: 1,
	cost_typical: 0.1,
	cost_high: 0.3,
	cost_mean: 0.15,
	complete: true,
	work_ms_typical: 20_000,
	work_ms_high: 60_000,
	interventions: 5,
	...change,
});

test('rates are shares of the ended work, and null with none', () => {
	expect(success_rate(metrics({}))).toBe(0.8);
	expect(pass_rate(metrics({}))).toBe(0.75);
	expect(stepped_in_rate(metrics({}))).toBe(0.5);

	const none = metrics({
		finished: 0,
		done: 0,
		scored: 0,
		passed: 0,
	});

	expect(success_rate(none)).toBeNull();
	expect(pass_rate(none)).toBeNull();
	expect(stepped_in_rate(none)).toBeNull();
});

test('a change is a share of what the figure was before', () => {
	expect(metric_change(0.15, 0.1)).toBeCloseTo(0.5, 10);
	expect(metric_change(0.05, 0.1)).toBeCloseTo(-0.5, 10);
	// Nothing to compare with, or nothing to take a share of.
	expect(metric_change(0.1, null)).toBeNull();
	expect(metric_change(null, 0.1)).toBeNull();
	expect(metric_change(0.1, 0)).toBeNull();
});

test('a rate changes in points', () => {
	expect(rate_change(0.9, 0.8)).toBeCloseTo(0.1, 10);
	expect(rate_change(null, 0.8)).toBeNull();
});

test('a change needs enough ended work in both periods', () => {
	const pair = (current: number, previous: number) => ({
		range: '7d' as const,
		current: metrics({ finished: current }),
		previous: metrics({ finished: previous }),
	});

	expect(enough_work(pair(5, 5))).toBe(true);
	expect(enough_work(pair(40, 4))).toBe(false);
	expect(enough_work(pair(4, 40))).toBe(false);
});

test('figures carry a change only when the periods can be compared', () => {
	const current = metrics({ cost_typical: 0.05, done: 9 });
	const previous = metrics({});

	const shown = work_figures({ range: '7d', current, previous });

	expect(shown.comparable).toBe(true);
	expect(shown.figures.volume).toEqual({ value: 10, change: 0 });
	// Cost halved; success went from 80% to 90%, ten points.
	expect(shown.figures.cost.change).toBeCloseTo(-0.5, 10);
	expect(shown.figures.success.value).toBe(0.9);
	expect(shown.figures.success.change).toBeCloseTo(0.1, 10);
	expect(shown.figures.time).toEqual({ value: 20_000, change: 0 });
	expect(shown.figures.stepped_in.value).toBe(0.5);

	const thin = work_figures({
		range: '7d',
		current,
		previous: metrics({ finished: 2, done: 2 }),
	});

	expect(thin.comparable).toBe(false);
	expect(thin.figures.cost).toEqual({ value: 0.05, change: null });
});
