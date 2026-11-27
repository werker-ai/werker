import type { FactoryStarterContent } from '@werkerai/domain';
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

type Content = Pick<FactoryStarterContent, 'teams' | 'members'>;

const props = (overrides = {}) => ({
	teams: starter.teams,
	members: starter.members,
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
	await render(Members, props());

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
		async (_content: Content, _reason: string) => {},
	);

	await render(Members, props({ change_team }));
	await page.getByRole('button', { name: 'Add member' }).click();

	expect(change_team).toHaveBeenCalledOnce();

	const [{ members }, reason] = change_team.mock.calls[0]!;

	expect(members.map((each) => `${each.role}:${each.name}`)).toEqual([
		'lead:Team Lead',
		'member:Reviewer',
		'member:Specialist',
	]);
	expect(reason).toBe('Added Specialist');
});

test('Make lead puts the specialist first as the lead', async () => {
	const change_team = vi.fn(
		async (_content: Content, _reason: string) => {},
	);

	await render(Members, props({ change_team }));
	await page
		.getByRole('button', { name: 'More for Reviewer' })
		.click();
	await page.getByRole('menuitem', { name: 'Make lead' }).click();

	const [{ members }] = change_team.mock.calls[0]!;

	expect(members.map((each) => `${each.role}:${each.name}`)).toEqual([
		'lead:Reviewer',
		'member:Team Lead',
	]);
});

test('the only specialist cannot be removed', async () => {
	await render(Members, props());
	await page
		.getByRole('button', { name: 'More for Reviewer' })
		.click();

	await expect
		.element(page.getByRole('menuitem', { name: 'Remove' }))
		.toHaveAttribute('data-disabled');
});

test('a role that cannot edit sees no actions', async () => {
	await render(Members, props({ editable: false }));

	await expect
		.element(page.getByRole('button', { name: 'Add member' }))
		.not.toBeInTheDocument();
});
