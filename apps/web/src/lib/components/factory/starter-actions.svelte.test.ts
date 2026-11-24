import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import StarterActions from './starter-actions.svelte';

test('a factory without a starter offers only to save one', async () => {
	const save_as = vi.fn().mockResolvedValue({ name: 'Briefings' });
	const update = vi.fn();
	await render(StarterActions, { starter: null, save_as, update });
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

test('a factory with a starter can update it or save a new one', async () => {
	const save_as = vi.fn().mockResolvedValue({ name: 'Copy' });
	const update = vi.fn().mockResolvedValue({ name: 'Briefing team' });
	await render(StarterActions, {
		starter: { id: 'starter', name: 'Briefing team' },
		save_as,
		update,
	});
	await expect
		.element(
			page.getByRole('button', { name: 'Save as new starter' }),
		)
		.toBeVisible();
	await page.getByRole('button', { name: 'Update starter' }).click();
	expect(update).toHaveBeenCalledOnce();
	expect(save_as).not.toHaveBeenCalled();
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent('Updated starter Briefing team.');
});

test('a failure is shown and nothing is reported as saved', async () => {
	const save_as = vi
		.fn()
		.mockRejectedValue(new Error('A starter needs one lead.'));

	await render(StarterActions, {
		starter: null,
		save_as,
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
