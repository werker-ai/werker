import * as Tooltip from '@werkerai/ui/tooltip';
import { readable } from 'svelte/store';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import ThreadPage from './+page.svelte';

const mocks = vi.hoisted(() => ({
	get_factory: vi.fn(),
	get_factory_thread: vi.fn(),
	live_events: vi.fn(),
	send_factory_message: vi.fn(),
	archive_factory_thread: vi.fn(),
	page: {
		params: { id: 'factory-1', thread_id: 'thread-1' },
		data: { run_permissions: { run_agent: true } },
	},
}));

vi.mock('#lib/remote/factories.remote.js', () => ({
	get_factory: mocks.get_factory,
	get_factory_thread: mocks.get_factory_thread,
	send_factory_message: mocks.send_factory_message,
	archive_factory_thread: mocks.archive_factory_thread,
}));

vi.mock('#lib/live-events.js', () => ({
	live_events: mocks.live_events,
}));

vi.mock('$app/state', () => ({ page: mocks.page }));

function set_feed(
	status = 'open',
	connected = true,
	room: {
		messages?: unknown[];
		turns?: unknown[];
		opened_from?: { id: string; subject: string };
	} = {},
) {
	mocks.get_factory_thread.mockResolvedValue({
		thread: {
			subject: 'Investigate the launch',
			status,
			team_id: 'team',
			created_at: '2026-11-27T18:00:00Z',
		},
		cost: { cost: 0.09, complete: true },
		participants: ['lead', 'member'],
		opened_from: room.opened_from ?? null,
		messages: room.messages ?? [],
		turns: room.turns ?? [],
	});
	mocks.live_events.mockReturnValue(readable({ connected }));
}

beforeEach(() => {
	vi.resetAllMocks();
	mocks.page.data.run_permissions.run_agent = true;
	mocks.get_factory.mockResolvedValue({
		name: 'Launch team',
		teams: [{ id: 'team', name: 'Team', purpose: '', position: 0 }],
		members: [
			{ agent_id: 'lead', name: 'Lead', role: 'lead', team_id: null },
			{
				agent_id: 'member',
				name: 'Researcher',
				role: 'member',
				team_id: 'team',
			},
		],
	});
	set_feed();
});

test('links back to the factory and sends to the lead in the watched thread', async () => {
	await render(ThreadPage, {}, { wrapper: Tooltip.Provider });
	await expect
		.element(
			page.getByRole('heading', { name: 'Investigate the launch' }),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'Launch team' }))
		.toHaveAttribute('href', '/factories/factory-1');
	await expect
		.element(page.getByRole('button', { name: /^To:/ }))
		.toHaveTextContent('To: Lead');
	await expect
		.element(
			page
				.getByRole('list', { name: 'In this room' })
				.getByRole('listitem')
				.filter({ hasText: 'Researcher' }),
		)
		.toBeVisible();
	await page
		.getByRole('textbox', { name: 'Message' })
		.fill('Check the plan');
	await page.getByRole('button', { name: 'Send message' }).click();
	expect(mocks.send_factory_message).toHaveBeenCalledWith(
		expect.objectContaining({
			factory_id: 'factory-1',
			thread_id: 'thread-1',
			recipient_agent_ids: ['lead'],
			content: 'Check the plan',
		}),
	);
	expect(mocks.live_events).toHaveBeenCalledWith(
		expect.stringMatching(
			/^\/factories\/factory-1\/threads\/thread-1\/activity\?since=/,
		),
		['thread', 'status'],
	);
});

test('shows who a message addresses, and a question waiting for the person as a card with its answer form', async () => {
	const message = (
		id: string,
		extra: {
			author_agent_id?: string;
			recipients: string[];
			content: string;
			run_id: string;
		},
	) => ({
		id,
		thread_id: 'thread-1',
		author: 'agent',
		author_agent_id: 'lead',
		artifacts: [],
		opened_room: null,
		created_at: '2026-01-01T00:00:00Z',
		...extra,
	});

	const turn = (run_id: string, status = 'done') => ({
		run_id,
		agent_id: 'member',
		message_id: 'ask',
		parent_run_id: 'lead-run',
		continues_run_id: null,
		listening: false,
		status,
		started_at: null,
		needs: status === 'needs_input' ? 'Which sources count?' : null,
		resumes: 0,
	});

	set_feed('open', true, {
		messages: [
			message('ask', {
				recipients: ['member'],
				content: 'Find sources',
				run_id: 'lead-run',
			}),
			message('reply', {
				author_agent_id: 'member',
				recipients: ['lead'],
				content: 'Found three',
				run_id: 'replied',
			}),
		],
		turns: [
			// A turn with a reply shows as the reply, not as a status.
			turn('replied'),
			turn('waiting', 'needs_input'),
		],
	});
	await render(ThreadPage, {}, { wrapper: Tooltip.Provider });

	// Both messages are between members: one line, opened to read them.
	await page
		.getByRole('button', { name: /2 messages between members/ })
		.click();
	await expect
		.element(
			page
				.getByRole('list', { name: 'Messages between members' })
				.getByText('Found three'),
		)
		.toBeVisible();
	await expect
		.element(
			page
				.getByRole('article', { name: 'Which sources count?' })
				.getByText('From Researcher · Investigate the launch'),
		)
		.toBeVisible();
});

test('a room opened from another links back to it', async () => {
	set_feed('open', true, {
		opened_from: { id: 'main', subject: 'Launch plan' },
	});
	await render(ThreadPage, {}, { wrapper: Tooltip.Provider });
	await expect
		.element(page.getByRole('link', { name: 'Launch plan' }))
		.toHaveAttribute('href', '/factories/factory-1/threads/main');
});

test('keeps reconnect status visible without removing the conversation', async () => {
	set_feed('open', false);
	await render(ThreadPage, {}, { wrapper: Tooltip.Provider });
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent('Reconnecting…');
	await expect
		.element(page.getByRole('region', { name: 'Messages' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('textbox', { name: 'Message' }))
		.toBeEnabled();
});

test('hides write controls from readers', async () => {
	mocks.page.data.run_permissions.run_agent = false;
	await render(ThreadPage, {}, { wrapper: Tooltip.Provider });
	await expect
		.element(
			page.getByRole('heading', { name: 'Investigate the launch' }),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('textbox', { name: 'Message' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('button', { name: 'Archive thread' }))
		.not.toBeInTheDocument();
});

test('marks archived threads and removes send and archive actions', async () => {
	set_feed('archived');
	await render(ThreadPage, {}, { wrapper: Tooltip.Provider });
	await expect
		.element(page.getByText('Archived', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByText('This thread is archived.'))
		.toBeVisible();
	await expect
		.element(page.getByRole('textbox', { name: 'Message' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('button', { name: 'Archive thread' }))
		.not.toBeInTheDocument();
});

test('disables archive while pending and reports failures without hiding the draft', async () => {
	const completion = Promise.withResolvers<void>();
	mocks.archive_factory_thread.mockReturnValue(completion.promise);
	await render(ThreadPage, {}, { wrapper: Tooltip.Provider });
	await page
		.getByRole('textbox', { name: 'Message' })
		.fill('Keep this draft');
	await page.getByRole('button', { name: 'Archive thread' }).click();
	await expect
		.element(page.getByRole('button', { name: 'Archiving…' }))
		.toBeDisabled();
	expect(mocks.archive_factory_thread).toHaveBeenCalledWith({
		factory_id: 'factory-1',
		thread_id: 'thread-1',
	});
	completion.reject(new Error('Unavailable'));
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent(
			'Could not archive this thread. Please try again.',
		);
	await expect
		.element(page.getByRole('textbox', { name: 'Message' }))
		.toHaveValue('Keep this draft');
	await expect
		.element(page.getByRole('button', { name: 'Archive thread' }))
		.toBeEnabled();
});
