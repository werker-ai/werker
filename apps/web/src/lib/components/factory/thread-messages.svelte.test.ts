import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import ThreadMessages from './thread-messages.svelte';

test('shows an empty conversation', async () => {
	await render(ThreadMessages, { messages: [] });

	await expect
		.element(
			page.getByText(
				'No messages yet. Send a task to start the conversation.',
			),
		)
		.toBeVisible();
});

test.each([
	['working', 'Researcher is working…', '/runs/run-1'],
	['reading', 'Researcher is reading…', '/runs/run-1'],
	[
		'needs_input',
		'Researcher is waiting for your answer',
		'/decisions',
	],
	['failed', 'Researcher failed without replying', '/runs/run-1'],
	['cancelled', 'Researcher was stopped', '/runs/run-1'],
	['empty', 'Researcher finished without replying', '/runs/run-1'],
] as const)(
	'shows a %s turn under the message it answers',
	async (state, label, href) => {
		await render(ThreadMessages, {
			messages: [
				{
					id: '1',
					author: 'You',
					recipients: ['Researcher'],
					body: 'Work',
					created_at: '2026-01-01T00:00:00Z',
					turns: [{ run_id: 'run-1', name: 'Researcher', state }],
				},
			],
		});

		const status = page.getByRole('status');

		await expect.element(status.getByText(label)).toBeVisible();
		await expect
			.element(status.getByRole('link'))
			.toHaveAttribute('href', href);
	},
);

test('links a message to the room its turn opened', async () => {
	await render(ThreadMessages, {
		messages: [
			{
				id: '1',
				author: 'Lead',
				recipients: [],
				body: 'Asked Bo in a room of our own.',
				created_at: '2026-01-01T00:00:00Z',
				opened_room: {
					subject: 'Queue check',
					href: '/factories/f/threads/side',
				},
			},
		],
	});
	await expect
		.element(
			page.getByRole('link', { name: 'Opened room: Queue check' }),
		)
		.toHaveAttribute('href', '/factories/f/threads/side');
});

test('distinguishes literal user messages from readable agent markdown', async () => {
	await render(ThreadMessages, {
		messages: [
			{
				id: 'user',
				author: 'You',
				is_user: true,
				recipients: ['Lead'],
				body: '**Keep this literal**',
				created_at: '2026-01-01T00:00:00Z',
			},
			{
				id: 'agent',
				author: 'Lead',
				recipients: [],
				body: '## Findings\n\nA **clear** result.\n\n- First finding\n- Second finding',
				created_at: '2026-01-01T00:01:00Z',
			},
		],
	});
	await expect
		.element(
			page
				.getByRole('article', { name: 'You' })
				.getByText('**Keep this literal**', { exact: true }),
		)
		.toBeVisible();
	await expect
		.element(
			page
				.getByRole('article', { name: 'Lead' })
				.getByRole('heading', { name: 'Findings' }),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByRole('listitem').filter({ hasText: 'First finding' }),
		)
		.toHaveTextContent('First finding');
	await expect
		.element(page.getByText('clear', { exact: true }))
		.toBeVisible();
});

test('shows addressed messages, downloadable artifacts and links to their runs', async () => {
	await render(ThreadMessages, {
		messages: [
			{
				id: 'message-1',
				author: 'Lead',
				recipients: ['Specialist'],
				body: 'Please investigate.',
				created_at: '2026-01-01T00:00:00Z',
				run_id: 'run-1',
				artifacts: [
					{
						id: 'file-1',
						name: 'report.csv',
						href: '/runs/run-1/files/file-1',
					},
				],
			},
		],
	});

	await expect
		.element(page.getByText('To: Specialist'))
		.toBeVisible();
	await expect
		.element(page.getByText('Please investigate.'))
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'View run' }))
		.toHaveAttribute('href', '/runs/run-1');
	await expect
		.element(
			page.getByRole('link', { name: 'View artifact: report.csv' }),
		)
		.toHaveAttribute('href', '/runs/run-1/files/file-1');
});
