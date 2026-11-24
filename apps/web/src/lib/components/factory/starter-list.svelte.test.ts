import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import StarterList from './starter-list.svelte';

const member = {
	instructions: 'Work',
	responsibilities: 'Deliver',
	model_id: 'model',
	allowed_tools: [],
};

const starters = [
	{
		id: 'starter',
		name: 'Briefing team',
		description: 'Editor and writer',
		members: [
			{ ...member, role: 'lead' as const, name: 'Editor' },
			{ ...member, role: 'member' as const, name: 'Writer' },
		],
	},
];

test('lists each starter with its team, and says so when there are none', async () => {
	const screen = await render(StarterList, {
		starters,
		editable: false,
		rename: vi.fn(),
		remove: vi.fn(),
	});

	await expect
		.element(page.getByText('Lead + 1 specialist: Editor, Writer'))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: /Rename/ }))
		.not.toBeInTheDocument();
	await screen.rerender({ starters: [] });
	await expect
		.element(page.getByText(/No starters yet/))
		.toBeVisible();
});

test('renames a starter', async () => {
	const rename = vi.fn().mockResolvedValue(undefined);
	await render(StarterList, {
		starters,
		editable: true,
		rename,
		remove: vi.fn(),
	});
	await page
		.getByRole('button', { name: 'Rename: Briefing team' })
		.click();
	await page
		.getByRole('textbox', { name: 'Starter name' })
		.fill('Weekly briefing team');
	await page.getByRole('button', { name: 'Save' }).click();
	expect(rename).toHaveBeenCalledWith({
		starter_id: 'starter',
		name: 'Weekly briefing team',
		description: 'Editor and writer',
	});
});

test('deletes a starter only after it is confirmed', async () => {
	const remove = vi.fn().mockResolvedValue(undefined);
	await render(StarterList, {
		starters,
		editable: true,
		rename: vi.fn(),
		remove,
	});
	await page
		.getByRole('button', { name: 'Delete: Briefing team' })
		.click();
	expect(remove).not.toHaveBeenCalled();
	await page
		.getByRole('alertdialog')
		.getByRole('button', { name: 'Delete' })
		.click();
	expect(remove).toHaveBeenCalledWith('starter');
});
