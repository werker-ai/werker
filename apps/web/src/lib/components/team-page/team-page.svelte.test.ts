import { starter_board } from '#lib/factory/board/convert.js';
import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import { starter } from '../starter/test-fixtures.ts';
import type { FactorySource, StarterSource } from './source.ts';
import TeamPage from './team-page.svelte';

const goto = vi.hoisted(() => vi.fn(async () => {}));

vi.mock('$app/navigation', () => ({ goto }));

const preset = {
	name: 'Specialist',
	instructions: 'Do the work.',
	responsibilities: 'The work.',
	model_id: 'model',
	allowed_tools: [],
};

const common = () => ({
	id: 'team-1',
	name: 'Briefing team',
	description: 'Writes and checks a weekly briefing.',
	board: starter_board(starter.teams, starter.members),
	change: { change: null, events: [] },
	room: { conversation_prompt: null, turn_limit: null, listen: true },
	builtin: { conversation_prompt: 'Be brief.', turn_limit: 24 },
	history: [],
	models: [{ id: 'model', label: 'Model', adapter: 'test' }],
	tools: [],
	prompt: 'Be brief.',
	presets: { lead: { ...preset, name: 'Lead' }, member: preset },
	editable: true,
	deletable: true,
	ask: vi.fn(async () => {}),
	apply: vi.fn(async () => {}),
	discard: vi.fn(async () => {}),
	change_team: vi.fn(async () => {}),
	save_member: vi.fn(async () => {}),
	save_room: vi.fn(async () => {}),
	remove: vi.fn(async () => {}),
});

const saved_team = (
	overrides: Partial<StarterSource> = {},
): StarterSource => ({
	...common(),
	kind: 'starter',
	outcomes: starter.outcomes,
	drift: [],
	rename: vi.fn(async () => {}),
	copy_in: vi.fn(async () => {}),
	...overrides,
});

const factory = (
	overrides: Partial<FactorySource> = {},
): FactorySource => ({
	...common(),
	kind: 'factory',
	starter: null,
	rename: vi.fn(async () => {}),
	remove_member: vi.fn(async () => {}),
	save_as: vi.fn(async () => ({ name: 'Briefing team' })),
	preview: vi.fn(async () => null),
	update: vi.fn(async () => ({ name: 'Briefing team' })),
	...overrides,
});

test('a saved team says so, and has Try it, a name to click and how its factories did', async () => {
	await render(
		TeamPage,
		{ source: saved_team() },
		{ wrapper: Tooltip.Provider },
	);

	await expect.element(page.getByText('Saved team')).toBeVisible();
	await expect
		.element(page.getByRole('heading', { level: 1 }))
		.toHaveTextContent('Briefing team');
	await expect
		.element(page.getByRole('link', { name: 'Try it' }))
		.toHaveAttribute('href', '/factories?new&starter=team-1');
	await expect
		.element(page.getByRole('button', { name: 'Briefing team' }))
		.toBeVisible();
	await expect
		.element(page.getByText('How its factories have done'))
		.toBeVisible();
	await expect
		.element(page.getByText('Factories that changed since'))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Save as starter' }))
		.not.toBeInTheDocument();
});

test('a factory has the same ask, board and room, with saving as a saved team instead', async () => {
	await render(
		TeamPage,
		{ source: factory() },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByRole('heading', { level: 1 }))
		.toHaveTextContent('Team');
	await expect
		.element(
			page.getByRole('textbox', {
				name: 'What should change in this team?',
			}),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('region', { name: 'Members' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('region', { name: 'Room settings' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Save as starter' }))
		.toBeVisible();
	await expect
		.element(page.getByText('Saved team'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('link', { name: 'Try it' }))
		.not.toBeInTheDocument();
	await expect
		.element(
			page.getByRole('heading', { level: 1 }).getByRole('button'),
		)
		.not.toBeInTheDocument();
	await expect
		.element(page.getByText('How its factories have done'))
		.not.toBeInTheDocument();
});

test("clicking a saved team's name renames it and keeps its description", async () => {
	const rename = vi.fn(async () => {});

	await render(
		TeamPage,
		{ source: saved_team({ rename }) },
		{ wrapper: Tooltip.Provider },
	);

	await page.getByRole('button', { name: 'Briefing team' }).click();
	await page
		.getByRole('textbox', { name: 'Click to rename' })
		.fill('Weekly team');
	await userEvent.keyboard('{Enter}');

	expect(rename).toHaveBeenCalledWith({
		name: 'Weekly team',
		description: 'Writes and checks a weekly briefing.',
	});
});

test('deleting a factory asks first, then deletes it and opens Factories', async () => {
	const remove = vi.fn(async () => {});

	goto.mockClear();
	await render(
		TeamPage,
		{ source: factory({ remove }) },
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('button', { name: 'Delete' }).click();

	await expect
		.element(page.getByRole('alertdialog'))
		.toMatchTextContent(/Delete factory Briefing team\?/);
	expect(remove).not.toHaveBeenCalled();

	// A DOM click: the test page's dock covers the dialog's footer.
	page
		.getByRole('alertdialog')
		.getByRole('button', { name: 'Delete' })
		.element()
		.dispatchEvent(new MouseEvent('click', { bubbles: true }));

	await vi.waitFor(() =>
		expect(goto).toHaveBeenCalledWith('/factories'),
	);
	expect(remove).toHaveBeenCalledOnce();
});

test('a factory that may not be deleted has no Delete', async () => {
	await render(
		TeamPage,
		{ source: factory({ deletable: false }) },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByRole('button', { name: 'Delete' }))
		.not.toBeInTheDocument();
});
