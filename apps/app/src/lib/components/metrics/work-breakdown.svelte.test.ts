import type { WorkGroup } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import WorkBreakdown from './work-breakdown.svelte';

const mocks = vi.hoisted(() => ({ breakdown: vi.fn() }));

vi.mock('#lib/remote/observability.remote.js', () => ({
	get_work_breakdown: mocks.breakdown,
}));

const group = (change: Partial<WorkGroup>): WorkGroup => ({
	key: '2',
	title: null,
	first_started_at: '2026-11-20T10:00:00.000Z',
	last_started_at: '2026-11-25T10:00:00.000Z',
	started: 10,
	finished: 10,
	done: 9,
	cost_total: 1,
	cost_typical: 0.05,
	cost_high: 0.2,
	cost_mean: 0.1,
	complete: true,
	work_ms_typical: 20_000,
	work_ms_high: 60_000,
	interventions: 5,
	...change,
});

beforeEach(() => {
	mocks.breakdown.mockReset();
});

test('an agent’s runs are compared by version first, an edit showing as a new row', async () => {
	mocks.breakdown.mockResolvedValue([
		group({}),
		group({
			key: '1',
			done: 6,
			cost_typical: 0.1,
		}),
		group({ key: null, finished: 3, done: 3, interventions: 0 }),
	]);
	await render(
		WorkBreakdown,
		{ scope: { kind: 'agent', id: 'a1' } },
		{ wrapper: Tooltip.Provider },
	);

	const latest = page.getByRole('row', { name: /Version 2/ });

	// 9 of 10 done at $0.05, where version 1 had 6 of 10 at $0.10.
	await expect.element(latest.getByText('90%')).toBeVisible();
	await expect
		.element(latest.getByText('$0.05', { exact: true }))
		.toBeVisible();
	await expect
		.element(
			page.getByRole('row', { name: /Version 1/ }).getByText('60%'),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByRole('row', {
				name: /Before the first saved version/,
			}),
		)
		.toBeVisible();
	expect(mocks.breakdown).toHaveBeenCalledWith({
		scope: { kind: 'agent', id: 'a1' },
		by: 'version',
		range: '30d',
	});
});

test('choosing Task compares the same thing asked again', async () => {
	mocks.breakdown.mockImplementation(({ by }: { by: string }) =>
		Promise.resolve(
			by === 'task'
				? [group({ key: 'abc', title: 'Make a CSV of 10 employees' })]
				: [group({})],
		),
	);
	await render(
		WorkBreakdown,
		{
			scope: { kind: 'workflow', id: 'w1' },
		},
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('radio', { name: 'Task' }).click();

	await expect
		.element(
			page.getByRole('row', { name: /Make a CSV of 10 employees/ }),
		)
		.toBeVisible();
	expect(mocks.breakdown).toHaveBeenLastCalledWith({
		scope: { kind: 'workflow', id: 'w1' },
		by: 'task',
		range: '30d',
	});
});

test('the workspace’s work is compared by model, not by version', async () => {
	mocks.breakdown.mockResolvedValue([
		group({ key: 'gpt-5.6-luna' }),
		group({ key: 'mixed' }),
		group({ key: null }),
	]);
	await render(
		WorkBreakdown,
		{ scope: { kind: 'workspace' } },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByRole('radio', { name: 'Version' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('row', { name: /gpt-5.6-luna/ }))
		.toBeVisible();
	await expect
		.element(page.getByRole('row', { name: /More than one model/ }))
		.toBeVisible();
	await expect
		.element(page.getByRole('row', { name: /Not recorded/ }))
		.toBeVisible();
	expect(mocks.breakdown).toHaveBeenCalledWith({
		scope: { kind: 'workspace' },
		by: 'model',
		range: '30d',
	});
});
