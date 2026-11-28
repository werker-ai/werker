import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import EditableTitle from './editable-title.svelte';

const props = (save = vi.fn()) => ({
	value: 'Briefing',
	label: 'Rename',
	required: true,
	save,
});

test('clicking the text edits it; Enter saves the trimmed text', async () => {
	const save = vi.fn();

	await render(EditableTitle, props(save), {
		wrapper: Tooltip.Provider,
	});
	await page.getByRole('button', { name: 'Briefing' }).click();
	await page
		.getByRole('textbox', { name: 'Rename' })
		.fill(' Weekly ');
	await userEvent.keyboard('{Enter}');

	expect(save).toHaveBeenCalledWith('Weekly');
	// The value stays until the page passes the saved one back.
	await expect.element(page.getByRole('button')).toHaveFocus();
});

test('Escape cancels, and an unchanged or empty name is not saved', async () => {
	const save = vi.fn();

	await render(EditableTitle, props(save), {
		wrapper: Tooltip.Provider,
	});
	await page.getByRole('button', { name: 'Briefing' }).click();
	await page.getByRole('textbox', { name: 'Rename' }).fill('Other');
	await userEvent.keyboard('{Escape}');
	await expect
		.element(page.getByRole('button', { name: 'Briefing' }))
		.toBeVisible();

	await page.getByRole('button', { name: 'Briefing' }).click();
	await page.getByRole('textbox', { name: 'Rename' }).fill('');
	await userEvent.keyboard('{Enter}');

	expect(save).not.toHaveBeenCalled();
});

test('leaving the input saves', async () => {
	const save = vi.fn();

	await render(EditableTitle, props(save), {
		wrapper: Tooltip.Provider,
	});
	await page.getByRole('button', { name: 'Briefing' }).click();
	await page.getByRole('textbox', { name: 'Rename' }).fill('Weekly');
	await userEvent.tab();

	expect(save).toHaveBeenCalledWith('Weekly');
});

test('without editable it is plain text', async () => {
	await render(
		EditableTitle,
		{ ...props(), editable: false },
		{ wrapper: Tooltip.Provider },
	);

	await expect.element(page.getByText('Briefing')).toBeVisible();
	await expect
		.element(page.getByRole('button'))
		.not.toBeInTheDocument();
});
