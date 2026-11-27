import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import StarterActions from './starter-actions.svelte';

test('a factory without a starter offers only to save one', async () => {
	const save_as = vi.fn().mockResolvedValue({ name: 'Briefings' });
	const update = vi.fn();
	await render(StarterActions, {
		starter: null,
		save_as,
		preview: vi.fn(),
		update,
	});
	await expect
		.element(page.getByRole('button', { name: 'Update starter' }))
		.not.toBeInTheDocument();
	await page.getByRole('button', { name: 'Save as starter' }).click();
	expect(save_as).toHaveBeenCalledOnce();
	expect(update).not.toHaveBeenCalled();
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent('Saved starter Briefings.');
});

const preview = {
	starter_id: 'starter',
	starter_name: 'Briefing team',
	factory_id: 'factory',
	factory_name: 'Weekly briefing',
	changes: [
		{
			part: { kind: 'member', label: 'Reviewer' },
			field: 'responsibilities',
			kind: 'changed',
			before: 'Check facts',
			after: 'Check facts and accessibility',
			lines: null,
		},
	],
} as const;

test('Update starter shows what it would copy first, then saves', async () => {
	const save_as = vi.fn().mockResolvedValue({ name: 'Copy' });
	const update = vi.fn().mockResolvedValue({ name: 'Briefing team' });
	await render(StarterActions, {
		starter: { id: 'starter', name: 'Briefing team' },
		save_as,
		preview: vi.fn().mockResolvedValue(preview),
		update,
	});
	await expect
		.element(
			page.getByRole('button', { name: 'Save as new starter' }),
		)
		.toBeVisible();
	await page.getByRole('button', { name: 'Update starter' }).click();

	const dialog = page.getByRole('dialog');

	await expect
		.element(
			dialog
				.getByRole('region', { name: 'Reviewer' })
				.getByText('Check facts and accessibility'),
		)
		.toBeVisible();
	expect(update).not.toHaveBeenCalled();
	await dialog
		.getByRole('button', { name: 'Update starter' })
		.click();
	expect(update).toHaveBeenCalledOnce();
	expect(save_as).not.toHaveBeenCalled();
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent('Updated starter Briefing team.');
});

test('Update starter says when there is nothing to copy', async () => {
	const update = vi.fn();
	await render(StarterActions, {
		starter: { id: 'starter', name: 'Briefing team' },
		save_as: vi.fn(),
		preview: vi.fn().mockResolvedValue({ ...preview, changes: [] }),
		update,
	});
	await page.getByRole('button', { name: 'Update starter' }).click();
	await expect
		.element(
			page
				.getByRole('dialog')
				.getByText(
					'Nothing to copy: Briefing team already has this team.',
				),
		)
		.toBeVisible();
	await expect
		.element(
			page
				.getByRole('dialog')
				.getByRole('button', { name: 'Update starter' }),
		)
		.not.toBeInTheDocument();
	expect(update).not.toHaveBeenCalled();
});

test('a failure is shown and nothing is reported as saved', async () => {
	const save_as = vi
		.fn()
		.mockRejectedValue(new Error('A starter needs one lead.'));

	await render(StarterActions, {
		starter: null,
		save_as,
		preview: vi.fn(),
		update: vi.fn(),
	});
	await page.getByRole('button', { name: 'Save as starter' }).click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('A starter needs one lead.');
	await expect
		.element(page.getByRole('status'))
		.not.toBeInTheDocument();
});
