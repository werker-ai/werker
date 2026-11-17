import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import RoomSettings from './room-settings.svelte';

const builtin = { conversation_prompt: 'Be brief.', turn_limit: 24 };

const unset = {
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
};

test('shows the built-in settings and saves only what was changed', async () => {
	const save = vi.fn().mockResolvedValue(undefined);
	await render(RoomSettings, {
		value: unset,
		builtin,
		editable: true,
		save,
	});
	await expect
		.element(
			page.getByRole('textbox', { name: 'How this team talks' }),
		)
		.toHaveValue('Be brief.');
	await expect
		.element(page.getByRole('button', { name: 'Save' }))
		.toBeDisabled();
	await page
		.getByRole('spinbutton', { name: 'Turns per message' })
		.fill('40');
	await page
		.getByRole('switch', { name: 'Everyone reads every message' })
		.click();
	await page.getByRole('button', { name: 'Save' }).click();
	// The built-in prompt left as it is stays the built-in.
	expect(save).toHaveBeenCalledWith({
		conversation_prompt: '',
		turn_limit: 40,
		listen: false,
	});
});

test('an edited prompt is saved, and a blank limit restores the built-in', async () => {
	const save = vi.fn().mockResolvedValue(undefined);
	await render(RoomSettings, {
		value: {
			conversation_prompt: 'Old',
			turn_limit: 5,
			listen: false,
		},
		builtin,
		editable: true,
		save,
	});
	await page
		.getByRole('textbox', { name: 'How this team talks' })
		.fill('Speak plainly.');
	await page
		.getByRole('spinbutton', { name: 'Turns per message' })
		.fill('');
	await page.getByRole('button', { name: 'Save' }).click();
	expect(save).toHaveBeenCalledWith({
		conversation_prompt: 'Speak plainly.',
		turn_limit: null,
		listen: false,
	});
});

test('refuses a limit that is not a whole number above 0', async () => {
	const save = vi.fn();
	await render(RoomSettings, {
		value: unset,
		builtin,
		editable: true,
		save,
	});
	await page
		.getByRole('spinbutton', { name: 'Turns per message' })
		.fill('0');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent(
			'Give a conversation prompt, and a whole number above 0 for the turn limit or leave it blank.',
		);
	expect(save).not.toHaveBeenCalled();
});

test('readers see the settings without a way to change them', async () => {
	await render(RoomSettings, {
		value: unset,
		builtin,
		editable: false,
		save: vi.fn(),
	});
	await expect
		.element(page.getByRole('button', { name: 'Save' }))
		.not.toBeInTheDocument();
	await expect
		.element(
			page.getByRole('switch', {
				name: 'Everyone reads every message',
			}),
		)
		.toBeDisabled();
});
