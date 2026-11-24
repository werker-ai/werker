import type { CostRollup, CostRollups } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import CostsView from './costs-view.svelte';

const mocks = vi.hoisted(() => ({ rollups: vi.fn() }));

vi.mock('#lib/observability.remote.js', () => ({
	get_cost_rollups: mocks.rollups,
}));

const parts = {
	model_cost: 0.5,
	sandbox_seconds: 0,
	sandbox_cost: 0,
	service_calls: 0,
	service_cost: 0,
	total: 0.5,
	complete: true,
};

const row = (change: Partial<CostRollup>): CostRollup => ({
	...parts,
	id: 'w1',
	name: 'Daily report',
	runs: 2,
	turns: 8,
	interventions: 5,
	interventions_per_run: 2.5,
	...change,
});

test('each roll-up row shows how often a person stepped in per run', async () => {
	const rollups: CostRollups = {
		agents: [
			row({
				id: 'a1',
				name: 'Writer',
				interventions: 0,
				interventions_per_run: null,
			}),
		],
		workflows: [row({})],
		factories: [],
		total: parts,
	};

	mocks.rollups.mockResolvedValue(rollups);
	await render(CostsView, { range: '7d' });

	const workflow = page.getByRole('row', { name: /Daily report/ });

	await expect.element(workflow).toBeVisible();

	// The column is hidden on a narrow window, so it is looked for in
	// the document, not on screen.
	await expect
		.element(page.getByText('Stepped in / run').first())
		.toBeInTheDocument();
	await expect
		.element(workflow.getByText('2.5', { exact: true }))
		.toBeInTheDocument();

	// An agent with no run of its own has no figure.
	await expect
		.element(
			page
				.getByRole('row', { name: /Writer/ })
				.getByText('—', { exact: true }),
		)
		.toBeInTheDocument();
	expect(mocks.rollups).toHaveBeenCalledWith('7d');
});
