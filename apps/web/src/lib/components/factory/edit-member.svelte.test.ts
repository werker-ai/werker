import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import EditMember from './edit-member.svelte';

const member = {
	id: 'member',
	agent_id: 'agent',
	name: 'Lead',
	instructions: 'Lead the team',
	role: 'lead' as const,
	responsibilities: 'Coordinate',
	model_id: 'model',
	allowed_tools: ['shell'],
};

test('edits member configuration and saves selected tools', async () => {
	const save = vi.fn().mockResolvedValue(undefined);
	await render(EditMember, {
		member,
		models: [
			{ id: 'model', label: 'First', adapter: 'test' },
			{ id: 'other', label: 'Other', adapter: 'test' },
		],
		save,
		cancel: vi.fn(),
	});
	await page.getByRole('button', { name: 'Model' }).click();
	await page.getByRole('option', { name: 'Other' }).click();
	await page.getByRole('textbox', { name: 'Name' }).fill('Scout');
	await page
		.getByRole('textbox', { name: 'Instructions' })
		.fill('Find sources');
	await page
		.getByRole('textbox', { name: 'Responsibilities' })
		.fill('Research');
	await page.getByRole('checkbox', { name: 'Shell' }).click();
	await page.getByRole('checkbox', { name: 'Classify' }).click();
	await page
		.getByRole('button', { name: 'Save configuration' })
		.click();
	expect(save).toHaveBeenCalledWith({
		name: 'Scout',
		instructions: 'Find sources',
		model_id: 'other',
		responsibilities: 'Research',
		allowed_tools: ['classify'],
	});
});

test('shows save errors without losing edits', async () => {
	const save = vi
		.fn()
		.mockRejectedValue(new Error('Model unavailable'));

	await render(EditMember, {
		member,
		models: [{ id: 'model', label: 'First', adapter: 'test' }],
		save,
		cancel: vi.fn(),
	});
	await page
		.getByRole('textbox', { name: 'Responsibilities' })
		.fill('New task');
	await page
		.getByRole('button', { name: 'Save configuration' })
		.click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('Model unavailable');
	await expect
		.element(page.getByRole('textbox', { name: 'Responsibilities' }))
		.toHaveValue('New task');
});
