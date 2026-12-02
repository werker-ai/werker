import type { BatchJob } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import RunBatch from './run-batch.svelte';

const mocks = vi.hoisted(() => ({ batch: vi.fn() }));

vi.mock('#lib/remote/run-record.remote.js', () => ({
	get_run_batch: mocks.batch,
}));

const job = (change: Partial<BatchJob>): BatchJob => ({
	run_id: 'job-1',
	key: 'o/r#1@abc',
	label: 'o/r#1 Bump vite',
	status: 'done',
	result: '**BUILD: pass**, tests pass.',
	needs: null,
	...change,
});

beforeEach(() => {
	vi.clearAllMocks();
});

test('each job is a row with its status, its result or what it waits for, and its run', async () => {
	mocks.batch.mockResolvedValue([
		job({}),
		job({
			run_id: 'job-2',
			label: 'o/r#2 Bump svelte',
			status: 'needs_input',
			result: null,
			needs: 'The install needs NPM_TOKEN.',
		}),
	]);
	await render(RunBatch, { run_id: 'run-a' });

	await expect
		.element(
			page.getByText('1 of 2 still working or waiting for you.'),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'o/r#1 Bump vite' }))
		.toHaveAttribute('href', '/runs/job-1');
	await expect
		.element(page.getByText('BUILD: pass, tests pass.'))
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'Waiting for you' }))
		.toHaveAttribute('href', '/runs/job-2');
	await expect
		.element(page.getByText('The install needs NPM_TOKEN.'))
		.toBeVisible();
});

test('a run that queued no jobs shows nothing', async () => {
	mocks.batch.mockResolvedValue([]);
	await render(RunBatch, { run_id: 'run-a' });

	await expect
		.element(page.getByText('Jobs'))
		.not.toBeInTheDocument();
	expect(mocks.batch).toHaveBeenCalledWith('run-a');
});
