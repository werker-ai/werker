import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import ConversationList from './conversation-list.svelte';

test('links to existing conversations and identifies archived ones', async () => {
	await render(ConversationList, {
		factory_id: 'factory-1',
		can_start: true,
		threads: [
			{
				id: 'thread-1',
				factory_id: 'factory-1',
				subject: 'Plan the launch',
				status: 'open',
				created_at: '2026-11-16T10:00:00Z',
			},
			{
				id: 'thread-2',
				factory_id: 'factory-1',
				subject: 'Previous work',
				status: 'archived',
				created_at: '2026-11-15T10:00:00Z',
			},
		],
	});
	await expect
		.element(page.getByRole('link', { name: 'Plan the launch' }))
		.toHaveAttribute('href', '/factories/factory-1/threads/thread-1');
	await expect
		.element(
			page.getByRole('link', { name: 'Previous work Archived' }),
		)
		.toHaveAttribute('href', '/factories/factory-1/threads/thread-2');
});

test('offers a conversation-first empty state', async () => {
	await render(ConversationList, {
		factory_id: 'factory-1',
		threads: [],
		can_start: true,
	});
	await expect
		.element(page.getByText('No conversations yet'))
		.toBeVisible();
	await expect
		.element(
			page.getByText(
				'Describe the work to start a conversation with your lead.',
			),
		)
		.toBeVisible();
});

test('does not ask read-only viewers to start a conversation', async () => {
	await render(ConversationList, {
		factory_id: 'factory-1',
		threads: [],
		can_start: false,
	});
	await expect
		.element(
			page.getByText(
				'Conversations with this team will appear here.',
			),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByText(
				'Describe the work to start a conversation with your lead.',
			),
		)
		.not.toBeInTheDocument();
});
