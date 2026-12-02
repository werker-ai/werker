import {
	archive_runs,
	cancel_run,
	rerun_run,
	restore_run,
} from '#lib/remote/runs.remote.js';
import { goto } from '$app/navigation';
import type { RunSummary } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import RunActions from './run-actions.svelte';

vi.mock('#lib/remote/runs.remote.js', () => ({
	archive_runs: vi.fn(),
	cancel_run: vi.fn(),
	rerun_run: vi.fn(),
	restore_run: vi.fn(),
}));

vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	invalidate: vi.fn(),
}));

const run: RunSummary = {
	id: 'run',
	status: 'needs_input',
	instructions: 'Report',
	attempts: 1,
	queued_at: '',
	started_at: null,
	finished_at: null,
	steps_total: 0,
	steps_done: 0,
	is_workflow: false,
	is_generating: false,
	agent_id: 'agent',
	agent_name: 'Analyst',
	workflow_id: null,
	workflow_name: null,
};

const permissions = {
	stop: true,
	archive: true,
	run_agent: true,
	run_workflow: true,
};

const confirm_stop = () =>
	page
		.getByRole('alertdialog')
		.getByRole('button', { name: 'Stop run' })
		.click();

beforeEach(() => {
	vi.resetAllMocks();
});

test('waiting agents offer edit, rerun and stop; stop acts on this execution', async () => {
	const onstopped = vi.fn();
	await render(
		RunActions,
		{ run, permissions, onstopped },
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByRole('link', { name: 'Edit agent' }))
		.toHaveAttribute('href', '/agents/agent');
	await page.getByRole('button', { name: 'Stop run' }).click();
	await confirm_stop();
	expect(cancel_run).toHaveBeenCalledWith('run');
	expect(onstopped).toHaveBeenCalledOnce();
});

test('run again executes the definition and navigates to the new execution, not New', async () => {
	vi.mocked(rerun_run).mockResolvedValue('next-run');
	await render(
		RunActions,
		{ run, permissions, onstopped: vi.fn() },
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('button', { name: 'Run again' }).click();
	expect(rerun_run).toHaveBeenCalledWith('run');
	expect(goto).toHaveBeenCalledWith('/runs/next-run');
});

test('stopped runs cannot be stopped again but their definition can still be edited', async () => {
	await render(
		RunActions,
		{
			run: { ...run, status: 'cancelled' },
			permissions,
			onstopped: vi.fn(),
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByRole('button', { name: 'Stop run' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('link', { name: 'Edit agent' }))
		.toBeVisible();
});

test('failed stop requests remain visible and do not pretend the run stopped', async () => {
	const onstopped = vi.fn();
	vi.mocked(cancel_run).mockRejectedValue(
		new Error('No longer active'),
	);
	await render(
		RunActions,
		{ run, permissions, onstopped },
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('button', { name: 'Stop run' }).click();
	await confirm_stop();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('No longer active');
	expect(onstopped).not.toHaveBeenCalled();
});

test('stop asks first; cancelling the confirmation leaves the run alone', async () => {
	await render(
		RunActions,
		{ run, permissions, onstopped: vi.fn() },
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('button', { name: 'Stop run' }).click();
	await page
		.getByRole('alertdialog')
		.getByRole('button', { name: 'Cancel' })
		.click();
	expect(cancel_run).not.toHaveBeenCalled();
});

test("actions follow the member's permissions", async () => {
	await render(
		RunActions,
		{
			run,
			permissions: {
				stop: false,
				archive: false,
				run_agent: false,
				run_workflow: true,
			},
			onstopped: vi.fn(),
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByRole('link', { name: 'Edit agent' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Run again' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('button', { name: 'Stop run' }))
		.not.toBeInTheDocument();
});

test('a finished run is archived after confirming, then leaves for the list', async () => {
	await render(
		RunActions,
		{
			run: { ...run, status: 'done' },
			permissions,
			onstopped: vi.fn(),
		},
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('button', { name: 'Archive' }).click();
	await page
		.getByRole('alertdialog')
		.getByRole('button', { name: 'Archive' })
		.click();
	expect(archive_runs).toHaveBeenCalledWith(['run']);
	expect(goto).toHaveBeenCalledWith('/runs');
});

test('a run still going cannot be archived; an archived one is restored', async () => {
	const going = await render(
		RunActions,
		{
			run,
			permissions,
			onstopped: vi.fn(),
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByRole('button', { name: 'Archive' }))
		.not.toBeInTheDocument();
	await going.unmount();
	await render(
		RunActions,
		{
			run: { ...run, status: 'done' },
			permissions,
			archived: true,
			onstopped: vi.fn(),
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByRole('button', { name: 'Archive' }))
		.not.toBeInTheDocument();
	await page.getByRole('button', { name: 'Restore' }).click();
	expect(restore_run).toHaveBeenCalledWith('run');
});
