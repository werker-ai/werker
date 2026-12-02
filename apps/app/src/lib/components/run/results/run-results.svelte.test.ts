import type { StepResult } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import RunResults from './run-results.svelte';

const mocks = vi.hoisted(() => ({ steps: vi.fn() }));

vi.mock('#lib/remote/runs.remote.js', () => ({
	get_run_steps: mocks.steps,
}));

const step = (change: Partial<StepResult>): StepResult => ({
	position: 0,
	resume: 0,
	name: 'Compare',
	status: 'done',
	summary: 'Compared the pages.',
	reason: null,
	account: null,
	files: [],
	...change,
});

beforeEach(() => {
	vi.clearAllMocks();
});

test('the account is shown under the result, part by part, with workarounds marked', async () => {
	mocks.steps.mockResolvedValue([
		step({
			account: {
				checked: ['Fetched both pages: 200 each.'],
				assumed: ['Prices are in US dollars.'],
				worked_around: ['Search failed; used the cached page.'],
			},
		}),
	]);
	await render(
		RunResults,
		{
			run_id: 'run-a',
			result: 'The result.',
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('The agent’s account', { exact: true }))
		.toBeVisible();

	for (const text of [
		'Checked',
		'Fetched both pages: 200 each.',
		'Assumed',
		'Prices are in US dollars.',
		'Worked around',
		'Search failed; used the cached page.',
		'1 worked around',
	])
		await expect
			.element(page.getByText(text, { exact: true }))
			.toBeVisible();
});

test('a run whose steps gave no account shows none', async () => {
	mocks.steps.mockResolvedValue([step({})]);
	await render(
		RunResults,
		{
			run_id: 'run-b',
			result: 'The result.',
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('The result.', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByText('The agent’s account', { exact: true }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByText('worked around'))
		.not.toBeInTheDocument();
});

test('an account without workarounds has no workaround mark, and empty parts are left out', async () => {
	mocks.steps.mockResolvedValue([
		step({
			account: {
				checked: ['Ran the tests: 12 passed.'],
				assumed: [],
				worked_around: [],
			},
		}),
	]);
	await render(
		RunResults,
		{
			run_id: 'run-c',
			result: 'The result.',
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(
			page.getByText('Ran the tests: 12 passed.', { exact: true }),
		)
		.toBeVisible();
	await expect
		.element(page.getByText('Assumed', { exact: true }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByText('worked around'))
		.not.toBeInTheDocument();
});
