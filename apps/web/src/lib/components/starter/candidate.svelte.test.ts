import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Candidate from './candidate.svelte';

const factory = {
	id: 'factory-1',
	name: 'To-Do Factory',
	description: 'Builds a to-do app.',
	members: [
		{ name: 'Team Lead', role: 'lead' as const },
		{ name: 'Developer', role: 'member' as const },
	],
	finished: 15,
};

test('a factory with no starter offers Save as starter', async () => {
	const save = vi.fn(async () => {});

	await render(
		Candidate,
		{ factory, editable: true, save },
		{ wrapper: Tooltip.Provider },
	);

	const members = page.getByRole('list', { name: 'Members' });

	await expect
		.element(members.getByRole('listitem').nth(0))
		.toHaveTextContent('TL Team Lead');
	await expect
		.element(members.getByRole('listitem').nth(1))
		.toHaveTextContent('DE Developer');
	await expect
		.element(page.getByText('15 requests finished'))
		.toBeVisible();
	await page.getByRole('button', { name: 'Save as starter' }).click();

	expect(save).toHaveBeenCalledWith('factory-1');
});

test('without permission there is nothing to save', async () => {
	await render(
		Candidate,
		{
			factory: { ...factory, finished: 0 },
			editable: false,
			save: vi.fn(async () => {}),
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('No requests finished yet'))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Save as starter' }))
		.not.toBeInTheDocument();
});
