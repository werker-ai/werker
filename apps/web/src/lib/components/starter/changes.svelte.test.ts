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

test('team changes read as one line each: renamed, new team, moved member', async () => {
	await render(Changes, {
		changes: [
			{
				part: { kind: 'team', label: 'API' },
				field: 'name',
				kind: 'changed',
				before: 'Backend',
				after: 'API',
				lines: null,
			},
			{
				part: { kind: 'team', label: 'Data' },
				field: 'team',
				kind: 'added',
				before: null,
				after: 'Schema and seed data',
				lines: null,
			},
			{
				part: { kind: 'member', label: 'Database Engineer' },
				field: 'team',
				kind: 'changed',
				before: 'Backend',
				after: 'Data',
				lines: null,
			},
		],
		teams: [{ name: 'API' }, { name: 'Data' }],
	});

	const lines = page
		.getByRole('region', { name: 'Teams' })
		.getByRole('listitem');

	await expect
		.element(lines.nth(0))
		.toHaveTextContent('~ Backend renamed API');
	await expect
		.element(lines.nth(1))
		.toHaveTextContent('+ New team Data Schema and seed data');
	await expect
		.element(lines.nth(2))
		.toHaveTextContent('→ Database Engineer moves Backend → Data');
	await expect
		.element(page.getByRole('region', { name: 'Database Engineer' }))
		.not.toBeInTheDocument();
});
