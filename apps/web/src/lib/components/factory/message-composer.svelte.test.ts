import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import MessageComposer from './message-composer.svelte';

test('requires an addressed message', async () => {
	const send = vi.fn();
	await render(MessageComposer, {
		members: [{ id: 'agent', name: 'Lead' }],
		send,
	});
	await expect
		.element(page.getByRole('button', { name: 'Send message' }))
		.toBeDisabled();
	await page.getByRole('textbox', { name: 'Message' }).fill('Task');
	await expect
		.element(page.getByRole('button', { name: 'Send message' }))
		.toBeDisabled();
	expect(send).not.toHaveBeenCalled();
});

test('retries the same addressed message with the same idempotency key', async () => {
	const send = vi
		.fn()
		.mockRejectedValueOnce(new Error('Unavailable'))
		.mockResolvedValueOnce(undefined);

	await render(MessageComposer, {
		members: [{ id: 'agent', name: 'Lead' }],
		send,
	});
	await page.getByRole('button', { name: /^To:/ }).click();
	await page.getByRole('checkbox', { name: 'Lead' }).click();
	await userEvent.keyboard('{Escape}');
	await page
		.getByRole('textbox', { name: 'Message' })
		.fill('Investigate');
	await page.getByRole('button', { name: 'Send message' }).click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('Unavailable');
	await expect
		.element(page.getByRole('textbox', { name: 'Message' }))
		.toHaveValue('Investigate');
	await page.getByRole('button', { name: 'Send message' }).click();
	expect(send).toHaveBeenCalledTimes(2);
	expect(send.mock.calls[0]?.[0]).toEqual(send.mock.calls[1]?.[0]);
});

test('starts a new conversation addressed to the lead', async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	await render(MessageComposer, {
		members: [
			{ id: 'lead', name: 'Lead' },
			{ id: 'member', name: 'Specialist' },
		],
		default_recipients: ['lead'],
		send,
	});
	await page.getByRole('textbox', { name: 'Message' }).fill('Start');
	await page.getByRole('button', { name: 'Send message' }).click();
	expect(send).toHaveBeenCalledWith(
		expect.objectContaining({
			recipient_agent_ids: ['lead'],
			content: 'Start',
		}),
	);
});

test('sends with Enter, keeps Shift+Enter as a newline, and restores focus', async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	await render(MessageComposer, {
		members: [{ id: 'lead', name: 'Lead' }],
		default_recipients: ['lead'],
		send,
	});
	const input = page.getByRole('textbox', { name: 'Message' });
	await input.fill('First line');
	await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
	await expect.element(input).toHaveValue('First line\n');
	expect(send).not.toHaveBeenCalled();
	await userEvent.keyboard('Second line{Enter}');
	await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
	expect(send).toHaveBeenCalledWith(
		expect.objectContaining({
			recipient_agent_ids: ['lead'],
			content: 'First line\nSecond line',
		}),
	);
	await expect.element(input).toHaveValue('');
	await expect.element(input).toHaveFocus();
});

test('addresses several members, or everyone, from the compact recipient control', async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	await render(MessageComposer, {
		members: [
			{ id: 'lead', name: 'Lead' },
			{ id: 'specialist', name: 'Researcher' },
			{ id: 'writer', name: 'Writer' },
		],
		default_recipients: ['lead'],
		send,
	});

	const to = page.getByRole('button', { name: /^To:/ });

	await expect.element(to).toHaveTextContent('To: Lead');
	await to.click();
	await page.getByRole('checkbox', { name: 'Writer' }).click();
	await expect.element(to).toHaveTextContent('To: Lead, Writer');
	await page
		.getByRole('button', { name: 'Everyone', exact: true })
		.click();
	await expect.element(to).toHaveTextContent('To: Everyone');
	await page.getByRole('checkbox', { name: 'Lead' }).click();
	await userEvent.keyboard('{Escape}');
	const input = page.getByRole('textbox', { name: 'Message' });
	await expect.element(input).toHaveFocus();
	await input.fill('Research this');
	await userEvent.keyboard('{Enter}');
	await vi.waitFor(() =>
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({
				// In the team's order, whatever order they were ticked in.
				recipient_agent_ids: ['specialist', 'writer'],
				content: 'Research this',
			}),
		),
	);
});

test('typing @name or @all addresses those members', async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	await render(MessageComposer, {
		members: [
			{ id: 'lead', name: 'Factory lead', role: 'lead' },
			{ id: 'specialist', name: 'Specialist A', role: 'member' },
			{ id: 'writer', name: 'Writer', role: 'member' },
		],
		default_recipients: ['lead'],
		send,
	});

	const to = page.getByRole('button', { name: /^To:/ });
	const input = page.getByRole('textbox', { name: 'Message' });

	await input.fill('@specialist-a please check this');
	await expect
		.element(to)
		.toHaveTextContent('To: Factory lead, Specialist A');
	// Deleting the mention keeps the member addressed.
	await input.fill('please check this');
	await expect
		.element(to)
		.toHaveTextContent('To: Factory lead, Specialist A');
	await input.fill('@all please check this');
	await expect.element(to).toHaveTextContent('To: Everyone');
	await userEvent.keyboard('{Enter}');
	await vi.waitFor(() =>
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({
				recipient_agent_ids: ['lead', 'specialist', 'writer'],
				content: '@all please check this',
			}),
		),
	);
});

test('ignores composing Enter and prevents duplicate sends while pending', async () => {
	const completion = Promise.withResolvers<void>();
	const send = vi.fn(() => completion.promise);
	await render(MessageComposer, {
		members: [{ id: 'lead', name: 'Lead' }],
		default_recipients: ['lead'],
		send,
	});
	const input = page.getByRole('textbox', { name: 'Message' });
	await input.fill('Work');
	input.element().dispatchEvent(
		new KeyboardEvent('keydown', {
			key: 'Enter',
			bubbles: true,
			isComposing: true,
		}),
	);
	expect(send).not.toHaveBeenCalled();
	await userEvent.keyboard('{Enter}');
	await expect.element(input).toBeDisabled();
	await expect
		.element(page.getByRole('button', { name: /^To:/ }))
		.toBeDisabled();
	await expect
		.element(page.getByRole('button', { name: 'Sending…' }))
		.toBeDisabled();
	input.element().dispatchEvent(
		new KeyboardEvent('keydown', {
			key: 'Enter',
			bubbles: true,
		}),
	);
	expect(send).toHaveBeenCalledTimes(1);
	completion.resolve();
	await expect.element(input).toBeEnabled();
});

test('does not offer sending in an archived thread', async () => {
	await render(MessageComposer, {
		members: [],
		send: vi.fn(),
		archived: true,
	});
	await expect
		.element(page.getByText('This thread is archived.'))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Send message' }))
		.not.toBeInTheDocument();
});
