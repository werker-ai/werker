import type {
	CostDetail,
	CostRow,
	CostRows,
	CostSums,
} from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import CostsView from './costs-view.svelte';

const mocks = vi.hoisted(() => ({ rows: vi.fn(), detail: vi.fn() }));

vi.mock('#lib/remote/observability.remote.js', () => ({
	get_cost_rows: mocks.rows,
	get_cost_detail: mocks.detail,
}));

const sums: CostSums = {
	model_cost: 0.5,
	sandbox_seconds: 0,
	sandbox_cost: 0,
	sandbox_complete: true,
	service_calls: 0,
	service_cost: 0,
	service_complete: true,
	total: 0.5,
};

const tokens = {
	input_tokens: 12_000,
	output_tokens: 300,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
};

const row = (change: Partial<CostRow>): CostRow => ({
	...sums,
	...tokens,
	kind: 'workflow',
	id: 'w1',
	name: 'Daily report',
	work: 2,
	cost_typical: 0.25,
	...change,
});

const costs = (rows: CostRow[]): CostRows => ({ rows, total: sums });

const nothing: CostDetail = { rooms: [], agents: [], work: [] };

beforeEach(() => {
	mocks.rows.mockReset();
	mocks.detail.mockReset().mockResolvedValue(nothing);
});

test('workflows and factories show first; agents are behind the type filter', async () => {
	mocks.rows.mockResolvedValue(
		costs([
			row({}),
			row({ kind: 'factory', id: 'f1', name: 'Briefings' }),
			row({ kind: 'agent', id: 'a1', name: 'Writer' }),
		]),
	);
	await render(
		CostsView,
		{ range: '7d' },
		{ wrapper: Tooltip.Provider },
	);

	const workflow = page.getByRole('row', { name: /Daily report/ });

	// Two pieces of work, typically $0.25 each, $0.50 in all.
	await expect
		.element(workflow.getByText('$0.25', { exact: true }))
		.toBeVisible();
	await expect
		.element(workflow.getByText('$0.50', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByRole('row', { name: /Briefings/ }))
		.toBeVisible();
	await expect
		.element(page.getByRole('row', { name: /Writer/ }))
		.not.toBeInTheDocument();

	await page.getByRole('button', { name: 'Clear' }).click();
	await expect
		.element(page.getByRole('row', { name: /Writer/ }))
		.toBeVisible();
	expect(mocks.rows).toHaveBeenCalledWith('7d');
});

test('a part with no price is shown as its amount, and marks the total', async () => {
	mocks.rows.mockResolvedValue({
		rows: [
			row({
				service_calls: 39,
				service_complete: false,
			}),
		],
		total: { ...sums, service_calls: 39, service_complete: false },
	});
	await render(
		CostsView,
		{ range: '7d' },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('39 calls · no price set'))
		.toBeVisible();
	await expect
		.element(
			page
				.getByRole('row', { name: /Daily report/ })
				.getByText('$0.50*'),
		)
		.toBeVisible();
});

test('a factory opens to its rooms, its spend per agent and its latest requests', async () => {
	mocks.rows.mockResolvedValue(
		costs([row({ kind: 'factory', id: 'f1', name: 'Briefings' })]),
	);
	mocks.detail.mockResolvedValue({
		rooms: [
			{
				thread_id: 't1',
				subject: 'Release notes',
				archived: false,
				started: 3,
				finished: 3,
				done: 2,
				cost_total: 0.4,
				cost_typical: 0.1,
				cost_high: 0.2,
				cost_mean: 0.13,
				complete: true,
				work_ms_typical: 12_000,
				work_ms_high: 30_000,
				interventions: 1,
				turns_typical: 4,
			},
		],
		agents: [
			{
				...tokens,
				id: 'a1',
				name: 'Lead',
				runs: 3,
				turns: 9,
				model_cost: 0.3,
			},
		],
		work: [
			{
				...sums,
				...tokens,
				total: 0.2,
				work_id: 'm1',
				run_id: null,
				thread_id: 't1',
				factory_id: 'f1',
				title: 'Summarise version 2',
				started_at: new Date().toISOString(),
				finished: true,
				done: true,
				runs: 4,
			},
		],
	} satisfies CostDetail);
	await render(
		CostsView,
		{ range: '30d' },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('Summarise version 2'))
		.not.toBeInTheDocument();
	await page
		.getByRole('button', { name: 'Show what Briefings holds' })
		.click();

	// Its room, with a link to it.
	await expect
		.element(page.getByRole('link', { name: 'Release notes' }))
		.toHaveAttribute('href', '/factories/f1/threads/t1');
	await expect
		.element(
			page
				.getByRole('table', { name: 'Spend per agent' })
				.getByText('Lead'),
		)
		.toBeVisible();
	// A request opens in its room, not as one run.
	await expect
		.element(page.getByRole('link', { name: 'Summarise version 2' }))
		.toHaveAttribute('href', '/factories/f1/threads/t1');
	expect(mocks.detail).toHaveBeenCalledWith({
		kind: 'factory',
		id: 'f1',
		range: '30d',
	});
});

test('a workflow’s run opens its trace', async () => {
	mocks.rows.mockResolvedValue(costs([row({})]));
	mocks.detail.mockResolvedValue({
		...nothing,
		work: [
			{
				...sums,
				...tokens,
				work_id: 'r1',
				run_id: 'r1',
				thread_id: null,
				factory_id: null,
				title: 'Report on Monday',
				started_at: new Date().toISOString(),
				finished: true,
				done: false,
				runs: 1,
			},
		],
	} satisfies CostDetail);
	await render(
		CostsView,
		{ range: '30d' },
		{ wrapper: Tooltip.Provider },
	);
	await page
		.getByRole('button', { name: 'Show what Daily report holds' })
		.click();

	await expect
		.element(page.getByRole('link', { name: 'Report on Monday' }))
		.toHaveAttribute('href', '/runs/r1?tab=trace');
	await expect.element(page.getByText('Not done')).toBeVisible();
});
