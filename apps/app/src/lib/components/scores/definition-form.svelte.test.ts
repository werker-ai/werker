import type { ScoreDefinition } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import DefinitionForm from './definition-form.svelte';

const targets = {
	agent: [{ id: 'a1', name: 'Counter' }],
	workflow: [],
	factory: [],
};

const definition: ScoreDefinition = {
	id: 'd1',
	name: 'Counted',
	question: 'Did it count?',
	scope_kind: 'agent',
	scope_id: 'a1',
	scope_name: 'Counter',
	sample_percent: 40,
	enabled: true,
	include_trace: true,
	builtin: null,
	updated_at: '2026-11-24T10:00:00Z',
};

test('a new score needs a name and a question, then saves what was entered', async () => {
	const onsave = vi.fn(async () => {});

	await render(DefinitionForm, {
		definition: null,
		targets,
		onsave,
		oncancel: () => {},
	});

	const save = page.getByRole('button', { name: 'Save' });

	await expect.element(save).toBeDisabled();
	await page.getByLabelText('Name').fill('Counted');
	await page.getByLabelText('Question').fill('Did it count?');
	await page.getByLabelText('Sample (% of runs)').fill('30');
	await save.click();

	expect(onsave).toHaveBeenCalledWith({
		name: 'Counted',
		question: 'Did it count?',
		scope_kind: 'all',
		scope_id: null,
		sample_percent: 30,
		enabled: true,
		include_trace: false,
	});
});

test('editing starts from the definition and can switch it off', async () => {
	const onsave = vi.fn(async () => {});

	await render(DefinitionForm, {
		definition,
		targets,
		onsave,
		oncancel: () => {},
	});

	await expect
		.element(page.getByLabelText('Name'))
		.toHaveValue('Counted');
	await expect
		.element(page.getByRole('combobox', { name: 'Agent' }))
		.toHaveTextContent('Counter');
	await page.getByRole('switch', { name: 'Score new runs' }).click();
	await page.getByRole('button', { name: 'Save' }).click();

	expect(onsave).toHaveBeenCalledWith({
		name: 'Counted',
		question: 'Did it count?',
		scope_kind: 'agent',
		scope_id: 'a1',
		sample_percent: 40,
		enabled: false,
		include_trace: true,
	});
});

test('a save that fails shows why and keeps what was entered', async () => {
	const oncancel = vi.fn();

	await render(DefinitionForm, {
		definition,
		targets,
		onsave: async () => {
			throw { body: { message: 'Keep the name to 80 characters.' } };
		},
		oncancel,
	});

	await page.getByRole('button', { name: 'Save' }).click();
	await expect
		.element(page.getByText('Keep the name to 80 characters.'))
		.toBeVisible();
	await expect
		.element(page.getByLabelText('Name'))
		.toHaveValue('Counted');
	await page.getByRole('button', { name: 'Cancel' }).click();
	expect(oncancel).toHaveBeenCalledOnce();
});
