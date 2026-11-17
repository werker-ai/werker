import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import CreateFactory from './create_factory.svelte';

test('creates a configured lead and specialist from templates', async () => {
	const create = vi.fn().mockResolvedValue(undefined);
	await render(CreateFactory, {
		agents: [{ id: 'agent', name: 'Template' }],
		models: [{ id: 'model', name: 'Model' }],
		create,
	});
	await page
		.getByRole('textbox', { name: 'Factory name' })
		.fill('Research');

	for (const role of ['Lead', 'Specialist 1']) {
		await page
			.getByRole('combobox', { name: `${role}: Agent template` })
			.click();
		await page.getByRole('option', { name: 'Template' }).click();
		await page
			.getByRole('combobox', { name: `${role}: Model` })
			.click();
		await page.getByRole('option', { name: 'Model' }).click();
	}

	const responsibilities = page.getByRole('textbox', {
		name: 'Responsibilities',
	});

	await responsibilities.nth(0).fill('Coordinate');
	await responsibilities.nth(1).fill('Research');
	await page.getByRole('checkbox', { name: 'Shell' }).first().click();
	await page.getByRole('button', { name: 'Create factory' }).click();
	expect(create).toHaveBeenCalledWith({
		name: 'Research',
		description: '',
		members: [
			{
				agent_id: 'agent',
				model_id: 'model',
				responsibilities: 'Coordinate',
				role: 'lead',
				allowed_tools: ['shell'],
			},
			{
				agent_id: 'agent',
				model_id: 'model',
				responsibilities: 'Research',
				role: 'member',
				allowed_tools: [],
			},
		],
	});
});

test('can create a factory from built-in presets without saved agents', async () => {
	const create = vi.fn().mockResolvedValue(undefined);
	await render(CreateFactory, {
		agents: [],
		models: [{ id: 'model', name: 'Model' }],
		create,
	});
	await page
		.getByRole('textbox', { name: 'Factory name' })
		.fill('Team');

	for (const role of ['Lead', 'Specialist 1']) {
		await page
			.getByRole('combobox', { name: `${role}: Model` })
			.click();
		await page.getByRole('option', { name: 'Model' }).click();
	}

	const responsibilities = page.getByRole('textbox', {
		name: 'Responsibilities',
	});

	await responsibilities.nth(0).fill('Coordinate');
	await responsibilities.nth(1).fill('Help');
	await page.getByRole('button', { name: 'Create factory' }).click();
	expect(create).toHaveBeenCalledWith(
		expect.objectContaining({
			members: [
				expect.objectContaining({
					agent_id: 'preset:lead',
					role: 'lead',
				}),
				expect.objectContaining({
					agent_id: 'preset:member',
					role: 'member',
				}),
			],
		}),
	);
});

test('requires a configured lead and specialist before creating', async () => {
	const create = vi.fn();
	await render(CreateFactory, {
		agents: [{ id: 'agent', name: 'Template' }],
		models: [{ id: 'model', name: 'Model' }],
		create,
	});

	await page.getByRole('button', { name: 'Create factory' }).click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('Complete all required fields.');
	expect(create).not.toHaveBeenCalled();
	await page.getByRole('button', { name: 'Add specialist' }).click();
	await expect
		.element(page.getByText('Specialist 2', { exact: true }))
		.toBeVisible();
	await page
		.getByRole('button', { name: 'Remove specialist' })
		.click();
	await expect
		.element(page.getByText('Specialist 2', { exact: true }))
		.not.toBeInTheDocument();
});
