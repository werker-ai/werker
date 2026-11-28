import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import StartConversation from './start-conversation.svelte';

const message_box = () =>
	page.getByRole('textbox', {
		name: 'What would you like the team to work on?',
	});

const callbacks = () => ({
	members: [
		{ id: 'lead', name: 'Factory lead' },
		{ id: 'member', name: 'Researcher' },
	],
	default_recipients: ['lead'],
	create: vi
		.fn<(subject: string) => Promise<string>>()
		.mockResolvedValue('thread-1'),
	send: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
	open: vi
		.fn<(thread_id: string) => Promise<void>>()
		.mockResolvedValue(undefined),
});

test('starts with the first message and derives the title from the brief', async () => {
	const props = callbacks();
	await render(StartConversation, props);
	await expect
		.element(page.getByRole('button', { name: 'Start conversation' }))
		.toBeDisabled();
	await message_box().fill(
		'  Investigate the issue\nand suggest a fix.  ',
	);
	await page
		.getByRole('button', { name: 'Start conversation' })
		.click();
	expect(props.create).toHaveBeenCalledExactlyOnceWith(
		'Investigate the issue and suggest a fix.',
	);
	expect(props.send).toHaveBeenCalledExactlyOnceWith({
		thread_id: 'thread-1',
		recipient_agent_ids: ['lead'],
		content: 'Investigate the issue\nand suggest a fix.',
		idempotency_key: expect.any(String),
	});
	expect(props.open).toHaveBeenCalledExactlyOnceWith('thread-1');
});

test('retains the message and retries the same thread and send key after a send failure', async () => {
	const props = callbacks();
	props.send.mockRejectedValueOnce(new Error('Unavailable'));
	await render(StartConversation, props);
	await message_box().fill('Investigate');
	await page
		.getByRole('button', { name: 'Start conversation' })
		.click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('Unavailable');
	await expect.element(message_box()).toHaveValue('Investigate');
	await expect.element(message_box()).toHaveAttribute('readonly');
	await expect
		.element(message_box())
		.toHaveAccessibleDescription(
			/Unavailable Your conversation was created\./,
		);
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent(
			'Your conversation was created. Your message is kept here; retry sends it to the same conversation.',
		);
	expect(props.open).not.toHaveBeenCalled();

	await page.getByRole('button', { name: 'Retry send' }).click();
	expect(props.create).toHaveBeenCalledTimes(1);
	expect(props.send).toHaveBeenCalledTimes(2);
	expect(props.send.mock.calls[0]).toEqual(props.send.mock.calls[1]);
	expect(props.open).toHaveBeenCalledExactlyOnceWith('thread-1');
});

test('retains an editable brief if creating the conversation fails', async () => {
	const props = callbacks();
	props.create.mockRejectedValueOnce(new Error('Could not create'));
	await render(StartConversation, props);
	await message_box().fill('Initial brief');
	await page
		.getByRole('button', { name: 'Start conversation' })
		.click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('Could not create');
	await expect.element(message_box()).toHaveValue('Initial brief');
	await message_box().fill('Updated brief');
	await page
		.getByRole('button', { name: 'Start conversation' })
		.click();
	expect(props.create).toHaveBeenLastCalledWith('Updated brief');
	expect(props.send).toHaveBeenCalledTimes(1);
});

test('retries only navigation when the message has already been sent', async () => {
	const props = callbacks();
	props.open.mockRejectedValueOnce(new Error('Navigation failed'));
	await render(StartConversation, props);
	await message_box().fill('Investigate');
	await page
		.getByRole('button', { name: 'Start conversation' })
		.click();
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent(
			'Your message was sent. Open the conversation to continue.',
		);
	await page
		.getByRole('button', { name: 'Open conversation' })
		.click();
	expect(props.create).toHaveBeenCalledTimes(1);
	expect(props.send).toHaveBeenCalledTimes(1);
	expect(props.open).toHaveBeenCalledTimes(2);
});

test('Enter submits, Shift+Enter adds a newline, and long briefs get compact titles', async () => {
	const props = callbacks();
	await render(StartConversation, props);
	const brief = 'A long request '.repeat(10);
	await message_box().fill(brief);
	await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
	expect(props.create).not.toHaveBeenCalled();
	await expect.element(message_box()).toHaveValue(`${brief}\n`);
	await userEvent.keyboard('{Enter}');
	expect(props.create).toHaveBeenCalledExactlyOnceWith(
		`${brief.slice(0, 79)}…`,
	);
});

test('rejects whitespace and does not submit while composing text', async () => {
	const props = callbacks();
	await render(StartConversation, props);
	await message_box().fill('   \n  ');
	await expect
		.element(page.getByRole('button', { name: 'Start conversation' }))
		.toBeDisabled();
	await message_box().fill('Investigate');
	message_box()
		.element()
		.dispatchEvent(
			new KeyboardEvent('keydown', {
				key: 'Enter',
				isComposing: true,
				bubbles: true,
				cancelable: true,
			}),
		);
	expect(props.create).not.toHaveBeenCalled();
});

test('does not show retry guidance while the first message is still sending', async () => {
	const props = callbacks();
	let finish!: () => void;
	props.send.mockImplementation(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	await render(StartConversation, props);
	await message_box().fill('Investigate');
	await page
		.getByRole('button', { name: 'Start conversation' })
		.click();
	await expect.poll(() => props.send.mock.calls.length).toBe(1);
	await expect
		.element(page.getByRole('status'))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('button', { name: 'Starting…' }))
		.toBeDisabled();
	finish();
	await expect.poll(() => props.open.mock.calls.length).toBe(1);
});

test('does not create a second conversation while a submission is pending', async () => {
	const props = callbacks();
	let finish!: (thread_id: string) => void;
	props.create.mockImplementation(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	await render(StartConversation, props);
	await message_box().fill('Investigate');
	await page
		.getByRole('button', { name: 'Start conversation' })
		.click();
	await expect
		.element(page.getByRole('button', { name: 'Starting…' }))
		.toBeDisabled();
	await message_box().click();
	await userEvent.keyboard('{Enter}');
	expect(props.create).toHaveBeenCalledTimes(1);
	finish('thread-1');
	await expect.poll(() => props.open.mock.calls.length).toBe(1);
});

test('while the team is being set up a message can be written but not sent, and is kept', async () => {
	const hold =
		'The team is nearly ready. Write your message now; you can send it as soon as the team is set up.';

	const props = callbacks();
	const view = await render(StartConversation, { ...props, hold });

	const start = page.getByRole('button', {
		name: 'Start conversation',
	});

	await message_box().fill('Draft the first briefing');
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent(hold);
	await expect.element(start).toBeDisabled();
	// Enter does not send it early either.
	await message_box().click();
	await userEvent.keyboard('{Enter}');
	expect(props.create).not.toHaveBeenCalled();
	expect(props.send).not.toHaveBeenCalled();

	// The team is ready: what was written is still there, and is sent.
	await view.rerender({ hold: '' });
	await expect
		.element(message_box())
		.toHaveValue('Draft the first briefing');
	await expect
		.element(page.getByRole('status'))
		.not.toBeInTheDocument();
	await start.click();
	expect(props.create).toHaveBeenCalledExactlyOnceWith(
		'Draft the first briefing',
	);
	expect(props.send).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			thread_id: 'thread-1',
			recipient_agent_ids: ['lead'],
			content: 'Draft the first briefing',
		}),
	);
	expect(props.open).toHaveBeenCalledExactlyOnceWith('thread-1');
});

const team = () => ({
	...callbacks(),
	members: [
		{ id: 'lead', name: 'Factory lead', role: 'lead' as const },
		{ id: 'member', name: 'Researcher', role: 'member' as const },
	],
});

test('@ opens the member menu; a pick addresses the member without starting', async () => {
	const props = team();
	await render(StartConversation, props);
	await message_box().click();
	await userEvent.keyboard('@res');
	await expect
		.element(
			page.getByRole('listbox', { name: 'Members to address' }),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('option', { name: /Researcher/ }))
		.toHaveAttribute('aria-selected', 'true');
	await userEvent.keyboard('{Enter}');
	await expect.element(message_box()).toHaveValue('@researcher ');
	await expect
		.element(page.getByRole('button', { name: /^To:/ }))
		.toHaveTextContent('To: Everyone');
	expect(props.create).not.toHaveBeenCalled();

	await userEvent.keyboard('find sources{Enter}');
	await vi.waitFor(() =>
		expect(props.send).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				recipient_agent_ids: ['lead', 'member'],
				content: '@researcher find sources',
			}),
		),
	);
});

test('/status starts a conversation that asks the lead for a report; /stop is not offered', async () => {
	const props = team();
	await render(StartConversation, props);
	await message_box().click();
	await userEvent.keyboard('/');
	expect(page.getByRole('option').all()).toHaveLength(1);
	await userEvent.keyboard('{Enter}');
	await vi.waitFor(() =>
		expect(props.send).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				thread_id: 'thread-1',
				recipient_agent_ids: ['lead'],
				content: expect.stringMatching(/^Status report, please/),
			}),
		),
	);
	expect(props.open).toHaveBeenCalledWith('thread-1');
});

test('with teams the person picks the room’s team, its lead is addressed, and create gets the team', async () => {
	const create = vi.fn().mockResolvedValue('thread-1');

	await render(StartConversation, {
		members: [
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
				id: 'bl',
				name: 'Backend Lead',
				role: 'team_lead' as const,
				team_id: 'be',
			},
		],
		teams: [
			{ id: 'fe', name: 'Frontend' },
			{ id: 'be', name: 'Backend' },
		],
		default_recipients: ['head'],
		create,
		send: vi.fn().mockResolvedValue(undefined),
		open: vi.fn().mockResolvedValue(undefined),
	});

	const room = page.getByRole('combobox', {
		name: /^Conversation for/,
	});

	await expect
		.element(room)
		.toHaveTextContent('Whole factory (leads)');
	await room.click();
	await page.getByRole('option', { name: 'Backend' }).click();
	await expect
		.element(page.getByRole('button', { name: /^To:/ }))
		.toHaveTextContent('To: Backend (via Backend Lead)');
	await message_box().fill('Build the orders API');
	await page
		.getByRole('button', { name: 'Start conversation' })
		.click();
	await vi.waitFor(() =>
		expect(create).toHaveBeenCalledWith('Build the orders API', 'be'),
	);
});
