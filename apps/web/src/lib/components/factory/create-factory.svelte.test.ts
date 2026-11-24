import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import CreateFactory from './create-factory.svelte';

const presets = [
	{
		role: 'lead' as const,
		name: 'Factory lead',
		instructions: 'Lead',
		responsibilities: 'Coordinate',
		model_id: null,
		allowed_tools: null,
		customised: false,
	},
	{
		role: 'member' as const,
		name: 'Specialist',
		instructions: 'Work',
		responsibilities: 'Deliver',
		model_id: 'other',
		allowed_tools: ['classify'],
		customised: true,
	},
];

const models = [
	{ id: 'model', label: 'First', adapter: 'test' },
	{ id: 'other', label: 'Other', adapter: 'test' },
];

test('creates a team from a name alone, each member from its preset', async () => {
	const create = vi.fn().mockResolvedValue(undefined);
	await render(CreateFactory, {
		agents: [],
		models,
		tools: ['shell'],
		presets,
		create,
	});
	await page
		.getByRole('textbox', { name: 'Factory name' })
		.fill('Research');
	await page
		.getByRole('textbox', { name: 'What this team works on' })
		.fill('Weekly briefings');
	await page.getByRole('button', { name: 'Create factory' }).click();
	expect(create).toHaveBeenCalledWith({
		name: 'Research',
		description: 'Weekly briefings',
		members: [
			{
				// Built-in lead: the first model and no tools.
				agent_id: 'preset:lead',
				model_id: 'model',
				responsibilities: 'Coordinate',
				role: 'lead',
				allowed_tools: [],
			},
			{
				// Edited specialist preset: its own model and tools.
				agent_id: 'preset:member',
				model_id: 'other',
				responsibilities: 'Deliver',
				role: 'member',
				allowed_tools: ['classify'],
			},
		],
	});
});

test('a built-in specialist gets the tools the tenant has', async () => {
	const create = vi.fn().mockResolvedValue(undefined);
	await render(CreateFactory, {
		agents: [],
		models,
		tools: ['shell'],
		presets: presets.map((preset) => ({
			...preset,
			model_id: null,
			allowed_tools: null,
		})),
		create,
	});
	await page
		.getByRole('textbox', { name: 'Factory name' })
		.fill('Team');
	await page.getByRole('button', { name: 'Create factory' }).click();
	expect(create).toHaveBeenCalledWith(
		expect.objectContaining({
			members: [
				expect.objectContaining({ role: 'lead', allowed_tools: [] }),
				expect.objectContaining({
					role: 'member',
					model_id: 'model',
					allowed_tools: ['shell'],
				}),
			],
		}),
	);
});

test('optional controls override the model and change the team', async () => {
	const create = vi.fn().mockResolvedValue(undefined);
	await render(CreateFactory, {
		agents: [{ id: 'agent', name: 'Template' }],
		models: [
			...models,
			{ id: 'third', label: 'Third', adapter: 'test' },
		],
		presets,
		create,
	});
	await page
		.getByRole('textbox', { name: 'Factory name' })
		.fill('Team');
	await page.getByRole('button', { name: 'Model' }).click();
	await page.getByRole('option', { name: 'Third' }).click();
	await page
		.getByRole('button', { name: 'Lead + 1 specialist' })
		.click();
	await expect
		.element(page.getByRole('link', { name: 'Edit presets' }))
		.toHaveAttribute('href', '/factories/presets');
	await page.getByRole('button', { name: 'Add specialist' }).click();
	await page
		.getByRole('combobox', { name: 'Specialist 2: Agent template' })
		.click();
	await page.getByRole('option', { name: 'Template' }).click();
	await userEvent.keyboard('{Escape}');
	await expect
		.element(
			page.getByRole('button', { name: 'Lead + 2 specialists' }),
		)
		.toBeVisible();
	await page.getByRole('button', { name: 'Create factory' }).click();
	expect(create).toHaveBeenCalledWith(
		expect.objectContaining({
			members: [
				expect.objectContaining({
					agent_id: 'preset:lead',
					model_id: 'third',
				}),
				expect.objectContaining({
					agent_id: 'preset:member',
					model_id: 'third',
				}),
				expect.objectContaining({
					agent_id: 'agent',
					role: 'member',
					model_id: 'third',
					responsibilities: 'Deliver',
				}),
			],
		}),
	);
});

test('needs a name, and keeps what was typed when creating fails', async () => {
	const create = vi.fn().mockRejectedValue(new Error('No model'));
	await render(CreateFactory, {
		agents: [],
		models,
		presets,
		create,
	});
	await expect
		.element(page.getByRole('button', { name: 'Create factory' }))
		.toBeDisabled();
	await page
		.getByRole('textbox', { name: 'Factory name' })
		.fill('Team');
	await page.getByRole('button', { name: 'Create factory' }).click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('No model');
	await expect
		.element(page.getByRole('textbox', { name: 'Factory name' }))
		.toHaveValue('Team');
});

const starters = [
	{
		id: 'starter',
		name: 'Briefing team',
		members: [
			{ role: 'lead' },
			{ role: 'member' },
			{ role: 'member' },
		],
	},
];

test('offers no starter choice until the tenant has saved one', async () => {
	await render(CreateFactory, {
		agents: [],
		models,
		presets,
		create: vi.fn(),
	});
	await expect
		.element(page.getByRole('combobox', { name: 'Start from' }))
		.not.toBeInTheDocument();
});

test('a starter supplies the team from a name alone, keeping its own models', async () => {
	const create = vi.fn().mockResolvedValue(undefined);
	await render(CreateFactory, {
		agents: [],
		models,
		presets,
		starters,
		create,
	});
	await page
		.getByRole('textbox', { name: 'Factory name' })
		.fill('Research');
	await page.getByRole('combobox', { name: 'Start from' }).click();
	await page.getByRole('option', { name: 'Briefing team' }).click();
	await expect
		.element(page.getByText('Lead + 2 specialists'))
		.toBeVisible();
	await page.getByRole('button', { name: 'Create factory' }).click();
	// The server resolves the starter's members; no model is forced on them.
	expect(create).toHaveBeenCalledWith({
		name: 'Research',
		description: '',
		members: [],
		starter_id: 'starter',
	});
});

test('a model picked with a starter is sent for the whole team', async () => {
	const create = vi.fn().mockResolvedValue(undefined);
	await render(CreateFactory, {
		agents: [],
		models,
		presets,
		starters,
		create,
	});
	await page
		.getByRole('textbox', { name: 'Factory name' })
		.fill('Research');
	await page.getByRole('combobox', { name: 'Start from' }).click();
	await page.getByRole('option', { name: 'Briefing team' }).click();
	await page.getByRole('button', { name: 'Model' }).click();
	await page.getByRole('option', { name: 'Other' }).click();
	await page.getByRole('button', { name: 'Create factory' }).click();
	expect(create).toHaveBeenCalledWith(
		expect.objectContaining({
			members: [],
			starter_id: 'starter',
			model_id: 'other',
		}),
	);
});
