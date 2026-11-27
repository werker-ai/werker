import { starter_marks } from '#lib/factory/starter.js';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Changes from './changes.svelte';
import { reviewer_change, starter } from './test-fixtures.ts';

test('a diff shows each member’s changes under that member', async () => {
	await render(Changes, {
		changes: [
			{
				part: null,
				field: 'turn_limit',
				kind: 'changed',
				before: null,
				after: 6,
				lines: null,
			},
			reviewer_change,
			{
				part: { kind: 'member', label: 'Tester' },
				field: 'member',
				kind: 'added',
				before: null,
				after: 'Tester',
				lines: null,
			},
		],
		marks: starter_marks(starter.members),
	});

	const reviewer = page.getByRole('region', { name: 'Reviewer' });

	await expect
		.element(reviewer)
		.toHaveTextContent(
			'RE Reviewer Responsibilities Before Check facts After Check facts and accessibility',
		);
	await expect
		.element(
			page
				.getByRole('region', { name: 'Room settings' })
				.getByText('Turns per message'),
		)
		.toBeVisible();
	await expect
		.element(
			page
				.getByRole('region', { name: 'Tester' })
				.getByText('· Added'),
		)
		.toBeVisible();
});
