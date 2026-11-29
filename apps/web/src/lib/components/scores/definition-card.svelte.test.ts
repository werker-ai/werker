import type { ScoreSummary } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import DefinitionCard from './definition-card.svelte';

const summary: ScoreSummary = {
	definition: {
		id: 'd1',
		name: 'Did what was asked',
		question: 'Did the run do what was asked?',
		scope_kind: 'workflow',
		scope_id: 'w1',
		scope_name: 'Daily count',
		sample_percent: 25,
		enabled: true,
		include_trace: false,
		builtin: 'did_what_was_asked',
		updated_at: '2026-11-24T10:00:00Z',
	},
	passed: 3,
	failed: 1,
	not_scored: 2,
	queued: 1,
	cost_usd: 0.05,
	failures: [
		{
			definition_id: 'd1',
			run_id: 'run-1',
			instructions: 'Count the files',
			workflow_name: 'Daily count',
			agent_name: null,
			reason: 'The result does not do what the task asked. (12% yes)',
			scored_at: new Date().toISOString(),
		},
	],
};

test('a definition shows its pass rate, how many were scored and its failing runs', async () => {
	await render(DefinitionCard, { summary });

	await expect
		.element(page.getByLabelText('Pass rate'))
		.toHaveTextContent('75%');
	await expect.element(page.getByText('3 of 4 passed')).toBeVisible();
	await expect
		.element(page.getByText('Workflow: Daily count · 25% of runs'))
		.toBeVisible();
	await expect
		.element(
			page.getByText(
				'1 waiting for a worker · 2 not scored · judge cost $0.05',
			),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'Daily count' }))
		.toHaveAttribute('href', '/runs/run-1');
	await expect
		.element(page.getByText(/does not do what the task asked/))
		.toBeVisible();
	// Editing and scoring past runs are not offered to everyone.
	await expect
		.element(page.getByRole('button', { name: 'Score' }))
		.not.toBeInTheDocument();
});

test('a definition without verdicts says so, and one switched off is marked', async () => {
	await render(DefinitionCard, {
		summary: {
			...summary,
			definition: { ...summary.definition, enabled: false },
			passed: 0,
			failed: 0,
			not_scored: 0,
			queued: 0,
			cost_usd: 0,
			failures: [],
		},
	});

	await expect
		.element(page.getByText('No verdicts yet'))
		.toBeVisible();
	await expect.element(page.getByText('Off')).toBeVisible();
	await expect
		.element(page.getByText('No failing runs in this range.'))
		.toBeVisible();
});

test('someone who may edit can open the editor and score past runs', async () => {
	const onedit = vi.fn();
	const onbackfill = vi.fn(async () => 7);

	await render(DefinitionCard, {
		summary,
		can_edit: true,
		onedit,
		onbackfill,
	});

	await page
		.getByRole('button', { name: 'Edit Did what was asked' })
		.click();
	expect(onedit).toHaveBeenCalledOnce();

	await page
		.getByLabelText(
			'How many past runs to score for Did what was asked',
		)
		.fill('50');
	await page
		.getByRole('button', { name: 'Score', exact: true })
		.click();

	expect(onbackfill).toHaveBeenCalledWith(50);
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent(
			'7 queued. A worker scores them; refresh to see verdicts.',
		);
});
