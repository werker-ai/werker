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
			{ id: 'lead', name: 'Factory lead', role: 'lead' as const },
			{
				id: 'specialist',
				name: 'Specialist A',
				role: 'member' as const,
			},
			{ id: 'writer', name: 'Writer', role: 'member' as const },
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

const team = [
	{ id: 'lead', name: 'Factory lead', role: 'lead' as const },
	{ id: 'specialist', name: 'Specialist A', role: 'member' as const },
	{ id: 'writer', name: 'Writer', role: 'member' as const },
];

test('@ opens a menu of the members, the lead and everyone; picking one addresses it', async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	await render(MessageComposer, {
		members: team,
		default_recipients: ['lead'],
		send,
	});
	await page.getByRole('textbox', { name: 'Message' }).click();
	await userEvent.keyboard('@');

	const menu = page.getByRole('listbox', {
		name: 'Members to address',
	});

	await expect.element(menu).toBeVisible();
	await expect
		.element(page.getByRole('group', { name: 'Members' }))
		.toBeVisible();
	expect(
		page
			.getByRole('option')
			.all()
			.map((option) => option.element().textContent?.trim()),
	).toEqual([
		expect.stringContaining('Factory lead'),
		expect.stringContaining('Specialist A'),
		expect.stringContaining('Writer'),
		expect.stringContaining('The lead'),
		expect.stringContaining('Everyone'),
	]);

	// Typing filters; Enter picks and does not send.
	await userEvent.keyboard('wr');
	expect(page.getByRole('option').all()).toHaveLength(1);
	await expect
		.element(page.getByRole('combobox', { name: 'Message' }))
		.toHaveAttribute(
			'aria-activedescendant',
			'factory-message-menu-member-writer',
		);
	await userEvent.keyboard('{Enter}');
	await expect.element(menu).not.toBeInTheDocument();
	await expect
		.element(page.getByRole('textbox', { name: 'Message' }))
		.toHaveValue('@writer ');
	await expect
		.element(page.getByRole('button', { name: /^To:/ }))
		.toHaveTextContent('To: Factory lead, Writer');
	expect(send).not.toHaveBeenCalled();

	// Closed, Enter sends to who was picked.
	await userEvent.keyboard('draft the post{Enter}');
	await vi.waitFor(() =>
		expect(send).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				recipient_agent_ids: ['lead', 'writer'],
				content: '@writer draft the post',
			}),
		),
	);
});

test('Escape closes the member menu and leaves what was typed', async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	await render(MessageComposer, {
		members: team,
		default_recipients: ['lead'],
		send,
	});
	await page.getByRole('textbox', { name: 'Message' }).click();
	await userEvent.keyboard('hello @al');
	await expect.element(page.getByRole('listbox')).toBeVisible();
	await userEvent.keyboard('{Escape}');
	await expect
		.element(page.getByRole('listbox'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('textbox', { name: 'Message' }))
		.toHaveValue('hello @al');
	expect(send).not.toHaveBeenCalled();
});

test('/status sends the lead a fixed request and is not sent as text', async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	await render(MessageComposer, {
		members: team,
		default_recipients: ['specialist'],
		send,
	});
	await page.getByRole('textbox', { name: 'Message' }).click();
	await userEvent.keyboard('/');
	await expect
		.element(page.getByRole('listbox', { name: 'Commands' }))
		.toBeVisible();
	// Without a way to stop the room, /stop is not offered.
	expect(page.getByRole('option').all()).toHaveLength(1);
	await userEvent.keyboard('sta{Enter}');
	await vi.waitFor(() =>
		expect(send).toHaveBeenCalledExactlyOnceWith({
			recipient_agent_ids: ['lead'],
			content: expect.stringMatching(/^Status report, please/),
			idempotency_key: expect.any(String),
		}),
	);
	await expect
		.element(page.getByRole('textbox', { name: 'Message' }))
		.toHaveValue('');
});

test('/stop stops the room and says what was stopped', async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	const stop = vi.fn().mockResolvedValue({ here: 2, elsewhere: 1 });
	await render(MessageComposer, {
		members: team,
		default_recipients: ['lead'],
		send,
		stop,
	});
	await page.getByRole('textbox', { name: 'Message' }).click();
	await userEvent.keyboard('/sto');
	await expect
		.element(page.getByRole('option', { name: /\/stop/ }))
		.toHaveAttribute('aria-selected', 'true');
	await userEvent.keyboard('{Enter}');
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent(
			'Stopped 2 turns in this room, and 1 turn in rooms opened from it. No follow-up turn will start.',
		);
	expect(stop).toHaveBeenCalledOnce();
	expect(send).not.toHaveBeenCalled();
	await expect
		.element(page.getByRole('textbox', { name: 'Message' }))
		.toHaveValue('');
});

test('/stop with nothing running says so, and a failure is shown', async () => {
	const stop = vi
		.fn()
		.mockResolvedValueOnce({ here: 0, elsewhere: 0 })
		.mockRejectedValueOnce(new Error('Not found'));

	await render(MessageComposer, {
		members: team,
		default_recipients: ['lead'],
		send: vi.fn(),
		stop,
	});
	await page.getByRole('textbox', { name: 'Message' }).click();
	await userEvent.keyboard('/stop{Enter}');
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent(
			'Nothing to stop: no turn in this room is queued, running or waiting.',
		);
	await userEvent.keyboard('/stop{Enter}');
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('Not found');
});

test('an unknown /word is sent as plain text', async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	await render(MessageComposer, {
		members: team,
		default_recipients: ['lead'],
		send,
	});
	await page.getByRole('textbox', { name: 'Message' }).click();
	await userEvent.keyboard('/deploy now{Enter}');
	await vi.waitFor(() =>
		expect(send).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ content: '/deploy now' }),
		),
	);
});

test('a member mention shows as a badge behind its text', async () => {
	await render(MessageComposer, {
		members: [
			{ id: 'lead', name: 'Lead', role: 'lead' as const },
			{ id: 'member', name: 'Specialist A' },
		],
		send: vi.fn(),
	});
	await page
		.getByRole('textbox', { name: 'Message' })
		.fill('@specialist-a and @lead, not @nobody or me@lead');

	await vi.waitFor(() =>
		expect(
			[
				...document.querySelectorAll(
					'[data-slot="mention-mirror"] [data-mention]',
				),
			].map((badge) => badge.textContent),
		).toEqual(['@specialist-a', '@lead']),
	);
});

const team_members = [
	{
		id: 'head',
		name: 'Factory Lead',
		role: 'lead' as const,
		team_id: null,
	},
	{
		id: 'fl',
		name: 'Frontend Lead',
		role: 'team_lead' as const,
		team_id: 'fe',
	},
	{
		id: 'sd',
		name: 'Storefront Developer',
		role: 'member' as const,
		team_id: 'fe',
	},
	{
		id: 'bl',
		name: 'Backend Lead',
		role: 'team_lead' as const,
		team_id: 'be',
	},
];

const teams = [
	{ id: 'fe', name: 'Frontend' },
	{ id: 'be', name: 'Backend' },
];

test('in a team room, typing @backend addresses Backend through its lead', async () => {
	const send = vi.fn().mockResolvedValue(undefined);

	await render(MessageComposer, {
		members: team_members,
		teams,
		room_team_id: 'fe',
		default_recipients: ['fl'],
		placeholder: 'Message Frontend…',
		send,
	});

	const to = page.getByRole('button', { name: /^To:/ });
	const input = page.getByRole('textbox', { name: 'Message' });

	await expect
		.element(to)
		.toHaveTextContent('To: Frontend (via Frontend Lead)');
	await input.fill('@all start');
	await expect
		.element(to)
		.toHaveTextContent('To: Frontend Lead, Storefront Developer');
	await input.fill('ask @backend about the cart');
	await userEvent.keyboard('{Enter}');
	await vi.waitFor(() =>
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({
				recipient_agent_ids: ['fl', 'sd', 'bl'],
			}),
		),
	);
});

test('in a team room the @ menu offers the room, then the teams', async () => {
	await render(MessageComposer, {
		members: team_members,
		teams,
		room_team_id: 'fe',
		send: vi.fn(),
	});

	await page.getByRole('textbox', { name: 'Message' }).fill('@');
	await expect
		.element(
			page.getByRole('option', { name: /Backend.*via Backend Lead/ }),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByRole('option', { name: /Storefront Developer/ }),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('option', { name: /^Backend Lead/ }))
		.not.toBeInTheDocument();
});
