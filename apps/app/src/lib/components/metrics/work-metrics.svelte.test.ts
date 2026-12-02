import type { WorkMetrics, WorkSummary } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import WorkMetricsStrip from './work-metrics.svelte';

const mocks = vi.hoisted(() => ({ metrics: vi.fn() }));

vi.mock('#lib/remote/observability.remote.js', () => ({
	get_work_metrics: mocks.metrics,
}));

const metrics = (change: Partial<WorkMetrics>): WorkMetrics => ({
	started: 12,
	finished: 10,
	done: 8,
	scored: 4,
	passed: 3,
	cost_total: 1.5,
	cost_typical: 0.1,
	cost_high: 0.3,
	cost_mean: 0.15,
	complete: true,
	work_ms_typical: 20_000,
	work_ms_high: 60_000,
	interventions: 5,
	...change,
});

const nothing = { value: null, change: null };

const summary = (change: Partial<WorkSummary>): WorkSummary => ({
	range: '30d',
	current: metrics({}),
	previous: metrics({}),
	comparable: true,
	figures: {
		volume: { value: 10, change: 0.25 },
		success: { value: 0.8, change: 0.1 },
		cost: { value: 0.1, change: -0.5 },
		time: { value: 20_000, change: 0.2 },
		stepped_in: { value: 0.5, change: 0 },
	},
	...change,
});

beforeEach(() => {
	mocks.metrics.mockReset();
});

test('a workflow’s runs show the five metrics and how each moved', async () => {
	mocks.metrics.mockResolvedValue(summary({}));
	await render(
		WorkMetricsStrip,
		{
			scope: { kind: 'workflow', id: 'w1' },
		},
		{ wrapper: Tooltip.Provider },
	);

	const strip = page.getByRole('region', {
		name: 'Runs, last 30 days',
	});

	await expect.element(strip).toBeVisible();
	// Finished 10 of the 12 that began, a quarter more than before.
	await expect.element(strip.getByText('12 began')).toBeVisible();
	await expect
		.element(strip.getByText('25%', { exact: true }))
		.toBeVisible();
	// 8 of 10 done, ten points up; the judge passed 3 of 4.
	await expect
		.element(strip.getByText('80%', { exact: true }))
		.toBeVisible();
	await expect.element(strip.getByText('10 pts')).toBeVisible();
	await expect
		.element(strip.getByText('Judge passed 3 of 4'))
		.toBeVisible();
	// Typical cost halved.
	await expect
		.element(strip.getByText('$0.10', { exact: true }))
		.toBeVisible();
	await expect
		.element(strip.getByText('high $0.30 · $1.50 in all'))
		.toBeVisible();
	await expect
		.element(strip.getByText('50%', { exact: true }))
		.toBeVisible();
	await expect
		.element(strip.getByText('20s', { exact: true }))
		.toBeVisible();
	await expect.element(strip.getByText('5 times')).toBeVisible();
	// More of the same, at the average of $0.15 each.
	await expect
		.element(
			strip.getByText(
				'At the average of these 10 runs ($0.15 each), 100 more would cost about $15.00 and 1,000 about $150.',
			),
		)
		.toBeVisible();
	expect(mocks.metrics).toHaveBeenCalledWith({
		scope: { kind: 'workflow', id: 'w1' },
		range: '30d',
	});
});

test('with too little work to compare, no change is shown and it says why', async () => {
	mocks.metrics.mockResolvedValue(
		summary({
			comparable: false,
			figures: {
				volume: { value: 10, change: null },
				success: { value: 0.8, change: null },
				cost: { value: 0.1, change: null },
				time: { value: 20_000, change: null },
				stepped_in: { value: 0.5, change: null },
			},
		}),
	);
	await render(
		WorkMetricsStrip,
		{
			scope: { kind: 'factory', id: 'f1' },
			range: '7d',
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(
			page.getByRole('region', { name: 'Requests, last 7 days' }),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByText(
				'Changes from the period before show once both periods have 5 finished.',
			),
		)
		.toBeVisible();
	await expect.element(page.getByText('pts')).not.toBeInTheDocument();
});

test('a part with no price marks the typical cost', async () => {
	mocks.metrics.mockResolvedValue(
		summary({ current: metrics({ complete: false }) }),
	);
	await render(
		WorkMetricsStrip,
		{ scope: { kind: 'workspace' } },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('$0.10*', { exact: true }))
		.toBeVisible();
	// The workspace's work is too mixed to project.
	await expect
		.element(page.getByText(/100 more would cost/))
		.not.toBeInTheDocument();
});

test('no work in either period says so', async () => {
	const none = metrics({ started: 0, finished: 0, done: 0 });

	mocks.metrics.mockResolvedValue(
		summary({
			current: none,
			previous: none,
			comparable: false,
			figures: {
				volume: { value: 0, change: null },
				success: nothing,
				cost: nothing,
				time: nothing,
				stepped_in: nothing,
			},
		}),
	);
	await render(
		WorkMetricsStrip,
		{
			scope: { kind: 'agent', id: 'a1' },
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('No runs in the last 30 days.'))
		.toBeVisible();
});
