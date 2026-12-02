import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import RunInterventions from './run-interventions.svelte';

const mocks = vi.hoisted(() => ({ interventions: vi.fn() }));

vi.mock('#lib/remote/run-record.remote.js', () => ({
	get_run_interventions: mocks.interventions,
}));

beforeEach(() => {
	vi.clearAllMocks();
});

test('says how many times a person stepped in, and how', async () => {
	mocks.interventions.mockResolvedValue({
		answers: 2,
		stops: 1,
		reruns: 0,
	});
	await render(
		RunInterventions,
		{ run_id: 'run-a' },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('Stepped in', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByText('3 times', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByText('(2 answers, 1 stop)', { exact: true }))
		.toBeVisible();
	expect(mocks.interventions).toHaveBeenCalledWith('run-a');
});

test('a rerun after a failure is named as one', async () => {
	mocks.interventions.mockResolvedValue({
		answers: 0,
		stops: 0,
		reruns: 1,
	});
	await render(
		RunInterventions,
		{ run_id: 'run-b' },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('1 time', { exact: true }))
		.toBeVisible();
	await expect
		.element(
			page.getByText('(1 rerun after failing)', { exact: true }),
		)
		.toBeVisible();
});

test('a run nobody touched says so', async () => {
	mocks.interventions.mockResolvedValue({
		answers: 0,
		stops: 0,
		reruns: 0,
	});
	await render(
		RunInterventions,
		{ run_id: 'run-c' },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('Nobody', { exact: true }))
		.toBeVisible();
});
