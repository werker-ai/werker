import { cancel_run, rerun_run } from '#lib/runs.remote.js';
import { goto } from '$app/navigation';
import type { RunSummary } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import RunActions from './run-actions.svelte';

vi.mock('#lib/runs.remote.js', () => ({
	cancel_run: vi.fn(),
	rerun_run: vi.fn(),
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
const run: RunSummary = {
	id: 'run',
	status: 'needs_input',
	instructions: 'Report',
	attempts: 1,
	queued_at: '',
	is_workflow: false,
	is_generating: false,
	agent_id: 'agent',
	agent_name: 'Analyst',
	workflow_id: null,
	workflow_name: null,
};
beforeEach(() => {
	vi.resetAllMocks();
});

test('waiting agents offer edit, rerun and stop; stop acts on this execution', async () => {
	const onstopped = vi.fn();
	await render(RunActions, { run, onstopped });
	await expect
		.element(page.getByRole('link', { name: 'Edit agent' }))
		.toHaveAttribute('href', '/agents/agent');
	await page.getByRole('button', { name: 'Stop run' }).click();
	expect(cancel_run).toHaveBeenCalledWith('run');
	expect(onstopped).toHaveBeenCalledOnce();
});

test('run again executes the definition and navigates to the new execution, not New', async () => {
	vi.mocked(rerun_run).mockResolvedValue('next-run');
	await render(RunActions, { run, onstopped: vi.fn() });
	await page.getByRole('button', { name: 'Run again' }).click();
	expect(rerun_run).toHaveBeenCalledWith('run');
	expect(goto).toHaveBeenCalledWith('/runs/next-run');
});

test('stopped runs cannot be stopped again but their definition can still be edited', async () => {
	await render(RunActions, {
		run: { ...run, status: 'cancelled' },
		onstopped: vi.fn(),
	});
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
	await render(RunActions, { run, onstopped });
	await page.getByRole('button', { name: 'Stop run' }).click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('No longer active');
	expect(onstopped).not.toHaveBeenCalled();
});
