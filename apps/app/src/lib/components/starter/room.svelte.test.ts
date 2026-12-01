import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Room from './room.svelte';

const builtin = { conversation_prompt: 'Be brief.', turn_limit: 24 };

const unset = {
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
};

async function open_room(
	props: Partial<Parameters<typeof render>[1]> = {},
) {
	const save = vi.fn().mockResolvedValue(undefined);

	await render(Room, {
		value: unset,
		builtin,
		editable: true,
		save,
		...props,
	});
	await page.getByRole('button', { name: /Room settings/ }).click();

	return save;
}

test('shows the settings in three lines', async () => {
	await render(Room, {
		value: {
			conversation_prompt: 'Own',
			turn_limit: 5,
			listen: false,
		},
		builtin,
		editable: true,
		save: vi.fn(),
	});

	const lines = page.getByRole('region', { name: 'Room settings' });

	await expect.element(lines).toMatchTextContent(/its own/);
	await expect
		.element(lines)
		.toMatchTextContent(/Turns per message: 5/);
	await expect
		.element(lines)
		.toMatchTextContent(/Members read only what is sent to them/);
});

test('saves only what was changed, the built-in prompt as null', async () => {
	const save = await open_room();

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
	expect(save).toHaveBeenCalledWith({
		conversation_prompt: null,
		turn_limit: 40,
		listen: false,
	});
});

test('an edited prompt is saved, and a blank limit restores the built-in', async () => {
	const save = await open_room({
		value: {
			conversation_prompt: 'Old',
			turn_limit: 5,
			listen: false,
		},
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
	const save = await open_room();

	await page
		.getByRole('spinbutton', { name: 'Turns per message' })
		.fill('0');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect
		.element(page.getByRole('alert'))
		.toMatchTextContent(/a whole number above 0/);
	expect(save).not.toHaveBeenCalled();
});

test('readers can look but not change them', async () => {
	await open_room({ editable: false });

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
