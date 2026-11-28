import type { RunScore } from '@werkerai/domain';
import { expect, test } from 'vitest';
import * as Tooltip from '@werkerai/ui/tooltip';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import RunVerdicts from './run-verdicts.svelte';

const score = (change: Partial<RunScore>): RunScore => ({
	run_id: 'run-1',
	definition_id: 'd1',
	definition_name: 'Did what was asked',
	question: 'Did the run do what was asked?',
	status: 'pass',
	reason: 'The result does what the task asked. (91% yes)',
	judge: 'classify@1 openai/judge',
	input_tokens: 900,
	output_tokens: 4,
	cost_usd: 0.02,
	source: 'run_end',
	queued_at: '2026-11-24T10:00:00Z',
	scored_at: '2026-11-24T10:00:05Z',
	...change,
});

test('a run shows each verdict with the judge’s reason and who judged', async () => {
	await render(
		RunVerdicts,
		{
			scores: [
				score({}),
				score({
					definition_id: 'd2',
					definition_name: 'Reported its problems',
					status: 'fail',
					reason: 'A tool failed and the run carried on. (8% yes)',
				}),
				score({
					definition_id: 'd3',
					definition_name: 'Result is grounded',
					status: 'not_scored',
					reason: 'Not scored: no judge available.',
					judge: null,
					cost_usd: null,
				}),
				score({
					definition_id: 'd4',
					definition_name: 'Counted',
					status: 'queued',
					reason: null,
					judge: null,
					cost_usd: null,
				}),
			],
		},
		{ wrapper: Tooltip.Provider },
	);

	const items = page.getByRole('listitem');

	await expect.element(items).toHaveLength(4);
	await expect
		.element(items.nth(0).getByText('Pass', { exact: true }))
		.toBeVisible();
	await expect
		.element(
			items
				.nth(0)
				.getByText(
					'Judged by classify@1 openai/judge · judge cost $0.02',
				),
		)
		.toBeVisible();
	await expect
		.element(items.nth(1).getByText('Fail', { exact: true }))
		.toBeVisible();
	await expect
		.element(
			items
				.nth(1)
				.getByText('A tool failed and the run carried on. (8% yes)'),
		)
		.toBeVisible();
	await expect
		.element(
			items.nth(2).getByText('Not scored: no judge available.'),
		)
		.toBeVisible();
	await expect
		.element(
			items.nth(3).getByText('Waiting for a worker to score it.'),
		)
		.toBeVisible();
});

test('a run without scores shows nothing', async () => {
	const { container } = await render(
		RunVerdicts,
		{ scores: [] },
		{ wrapper: Tooltip.Provider },
	);

	expect(container.textContent?.trim()).toBe('');
});
