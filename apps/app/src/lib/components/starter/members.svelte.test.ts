import {
	starter_board,
	starter_plan,
} from '#lib/factory/board/convert.js';
import type { Board } from '#lib/factory/board/types.js';
import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Members from './members.svelte';
import { starter } from './test-fixtures.ts';

const models = [
	{ id: 'openai/luna', label: 'Luna', adapter: 'openai' },
];

const preset = {
	name: 'Specialist',
	instructions: 'Do the work.',
	responsibilities: 'The work.',
	model_id: 'openai/luna',
	allowed_tools: ['shell'],
};

const props = (overrides = {}) => ({
	board: starter_board(starter.teams, starter.members),
	kind: 'starter' as const,
	models,
	tools: ['shell', 'classify'],
	prompt: 'Be brief.',
	presets: { lead: { ...preset, name: 'Lead' }, member: preset },
	editable: true,
	save: vi.fn(async () => {}),
	change_team: vi.fn(async () => {}),
	...overrides,
});

test('each member is a card with its mark, role and responsibilities', async () => {
	await render(Members, props(), { wrapper: Tooltip.Provider });

	await expect.element(page.getByText('Team Lead')).toBeVisible();
	const reviewer = page.getByRole('article').nth(1);

	await expect
		.element(reviewer.getByRole('heading', { name: 'Reviewer' }))
		.toBeVisible();
	await expect
		.element(reviewer.getByText('Specialist'))
		.toBeVisible();
	await expect
		.element(reviewer.getByText('Check facts'))
		.toBeVisible();
});

test('Add member saves the team with a new specialist from the preset', async () => {
	const change_team = vi.fn(
		async (_next: Board, _reason: string) => {},
	);

	await render(Members, props({ change_team }), {
		wrapper: Tooltip.Provider,
	});
	await page.getByRole('button', { name: 'Add member' }).click();

	expect(change_team).toHaveBeenCalledOnce();

	const [next, reason] = change_team.mock.calls[0]!;
	const { members } = starter_plan(next);

	expect(members.map((each) => `${each.role}:${each.name}`)).toEqual([
		'lead:Team Lead',
		'member:Reviewer',
		'member:Specialist',
	]);
	expect(reason).toBe('Added Specialist');
});

test('Make lead puts the specialist first as the lead', async () => {
	const change_team = vi.fn(
		async (_next: Board, _reason: string) => {},
	);

	await render(Members, props({ change_team }), {
		wrapper: Tooltip.Provider,
	});
	await page
		.getByRole('button', { name: 'More for Reviewer' })
		.click();
	await page.getByRole('menuitem', { name: 'Make lead' }).click();

	const { members } = starter_plan(change_team.mock.calls[0]![0]);

	expect(members.map((each) => `${each.role}:${each.name}`)).toEqual([
		'lead:Reviewer',
		'member:Team Lead',
	]);
});

test('the only specialist cannot be removed', async () => {
	await render(Members, props(), { wrapper: Tooltip.Provider });
	await page
		.getByRole('button', { name: 'More for Reviewer' })
		.click();

	await expect
		.element(page.getByRole('menuitem', { name: 'Remove' }))
		.toHaveAttribute('data-disabled');
});

test('a role that cannot edit sees no actions', async () => {
	await render(Members, props({ editable: false }), {
		wrapper: Tooltip.Provider,
	});

	await expect
		.element(page.getByRole('button', { name: 'Add member' }))
		.not.toBeInTheDocument();
});

test('a factory member is removed after a confirm that says its messages stay', async () => {
	const remove = vi.fn(async () => {});

	await render(
		Members,
		props({ kind: 'factory', remove, board: two_members() }),
		{ wrapper: Tooltip.Provider },
	);
	await page
		.getByRole('button', { name: 'More for Reviewer' })
		.click();
	await page.getByRole('menuitem', { name: 'Remove' }).click();

	await expect
		.element(page.getByRole('alertdialog'))
		.toMatchTextContent(/Their messages and turns stay/);
	expect(remove).not.toHaveBeenCalled();

	await confirm();

	await vi.waitFor(() =>
		expect(remove).toHaveBeenCalledWith(
			expect.objectContaining({ name: 'Reviewer' }),
		),
	);
});

test('a refused removal shows why, in the confirm', async () => {
	const remove = vi.fn(async () => {
		throw new Error('Not while the team is working.');
	});

	await render(
		Members,
		props({ kind: 'factory', remove, board: two_members() }),
		{ wrapper: Tooltip.Provider },
	);
	await page
		.getByRole('button', { name: 'More for Reviewer' })
		.click();
	await page.getByRole('menuitem', { name: 'Remove' }).click();
	await confirm();

	await expect
		.element(page.getByRole('alert'))
		.toMatchTextContent(/Not while the team is working\./);
});

test('Edit opens the member editor in a sheet', async () => {
	await render(Members, props({ kind: 'factory' }), {
		wrapper: Tooltip.Provider,
	});
	await page.getByRole('button', { name: 'Edit Reviewer' }).click();

	await expect
		.element(page.getByRole('dialog', { name: 'Edit Reviewer' }))
		.toMatchTextContent(/Changes this factory only\./);
});

/** A one-team board with two specialists, so one may go. */
function two_members() {
	return starter_board(starter.teams, [
		...starter.members,
		{ ...starter.members[1]!, name: 'Writer' },
	]);
}

/** Confirms in the dialog; a DOM click, as the test page's dock covers it. */
async function confirm() {
	const button = page
		.getByRole('alertdialog')
		.getByRole('button', { name: 'Remove' });

	await expect.element(button).toBeVisible();
	button
		.element()
		.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}
