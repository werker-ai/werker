import * as db_api from '@werkerai/db';
import { expect, test, vi } from 'vitest';
import { run_batch } from './batch.ts';
import type { RunScope } from '../scope.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	load_run_workflow: vi.fn(),
	queue_batch: vi.fn(async () => ({ jobs: 1, skipped: 0 })),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const scope = {
	db: {},
	workspace_id: 't',
	run_id: 'run',
} as RunScope;

test('each job is the for_each step alone, given its item and the brief', async () => {
	const brief = { done: ['Tests pass'], assumed: [] };

	vi.mocked(db_api.load_run_workflow).mockResolvedValue({
		steps: [],
		brief,
	});

	const agent = { id: 'a', name: 'Checker', instructions: 'Check.' };

	expect(
		await run_batch(scope)(
			1,
			{
				name: 'Check',
				instructions: 'Run the tests.',
				agent,
				for_each: 2,
			},
			[{ key: 'o/r#1@a', label: 'o/r#1', input: 'Bump vite' }],
		),
	).toEqual({ jobs: 1, skipped: 0 });

	const [, workspace, run, batch] = vi.mocked(db_api.queue_batch).mock
		.calls[0]!;

	expect([workspace, run, batch.position, batch.concurrency]).toEqual(
		['t', 'run', 1, 2],
	);
	expect(batch.jobs).toEqual([
		{
			key: 'o/r#1@a',
			label: 'o/r#1',
			workflow: {
				steps: [
					{
						name: 'Check',
						instructions: expect.stringContaining(
							'Do this for one item: o/r#1.',
						),
						agent,
					},
				],
				brief,
			},
		},
	]);
});
