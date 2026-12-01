import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import MemberEditor from './member-editor.svelte';

const member = {
	name: 'Reviewer',
	instructions: 'Check every claim.',
	responsibilities: 'Checks facts.',
	model_id: 'openai/luna',
	allowed_tools: ['shell'],
};

const models = [
	{ id: 'openai/luna', label: 'Luna', adapter: 'openai' },
];

test('Save is off until something changes, then saves the change', async () => {
	const save = vi.fn(async () => {});

	await render(MemberEditor, {
		member,
		models,
		tools: ['shell', 'classify'],
		prompt: 'Be brief.',
		save,
	});

	const button = page.getByRole('button', { name: 'Save' });

	await expect.element(button).toBeDisabled();
	await page.getByRole('button', { name: 'classify' }).click();
	await expect.element(button).toBeEnabled();
	await button.click();

	expect(save).toHaveBeenCalledWith({
		...member,
		allowed_tools: ['shell', 'classify'],
	});
});

test('each tool says what it does, and the preview shows what a member is told', async () => {
	await render(MemberEditor, {
		member,
		models,
		tools: ['shell'],
		prompt: 'Be brief.',
		save: vi.fn(async () => {}),
	});

	await expect
		.element(
			page.getByText(
				'Runs commands and works with files in its own sandbox.',
			),
		)
		.toBeVisible();
	await expect
		.element(page.getByText('Be brief.'))
		.not.toBeInTheDocument();
	await page
		.getByRole('button', { name: 'How this member will be told' })
		.click();
	await expect
		.element(page.getByText('Be brief. Check every claim.'))
		.toBeVisible();
});
