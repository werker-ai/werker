import { room_feed } from '#lib/factory/fold.js';
import { member_marks } from '#lib/factory/marks.js';
import { room_messages } from '#lib/factory/room-view.js';
import type { FactoryMessage, FactoryTurn } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import ThreadMessages from './thread-messages.svelte';

const marks = member_marks([
	{ agent_id: 'lead', name: 'Team Lead' },
	{ agent_id: 'dev', name: 'SvelteKit Developer' },
]);

function message(
	id: string,
	author_agent_id: string | null,
	recipients: string[],
	content: string,
	extra: Partial<FactoryMessage> = {},
): FactoryMessage {
	return {
		id,
		thread_id: 'room',
		author: author_agent_id ? 'agent' : 'user',
		author_agent_id,
		recipients,
		content,
		run_id: author_agent_id ? `run-${id}` : null,
		artifacts: [],
		opened_room: null,
		created_at: '2026-11-27T18:28:00Z',
		...extra,
	};
}

const turn = (
	run_id: string,
	agent_id: string,
	message_id: string,
	extra: Partial<FactoryTurn> = {},
): FactoryTurn => ({
	run_id,
	agent_id,
	message_id,
	parent_run_id: null,
	continues_run_id: null,
	listening: false,
	status: 'done',
	started_at: null,
	needs: null,
	resumes: 0,
	...extra,
});

function shown(
	messages: FactoryMessage[],
	turns: FactoryTurn[] = [],
) {
	return render(
		ThreadMessages,
		{
			feed: room_feed(room_messages(messages, turns, marks), turns),
			marks,
			factory_id: 'f',
		},
		{ wrapper: Tooltip.Provider },
	);
}

test('shows an empty conversation', async () => {
	await shown([]);

	await expect
		.element(
			page.getByText(
				'No messages yet. Send a task to start the conversation.',
			),
		)
		.toBeVisible();
});

test('replies to the person show in full; messages between members fold into one line that opens', async () => {
	await shown(
		[
			message('hi', null, ['lead', 'dev'], '@all say hi'),
			message('lead-hi', 'lead', [], 'Hi, I lead.'),
			message('ask', 'lead', ['dev'], 'Send the snapshot.', {
				created_at: '2026-11-27T18:28:30Z',
			}),
			message('reply', 'dev', ['lead'], 'Nothing built yet.', {
				created_at: '2026-11-27T18:29:05Z',
			}),
		],
		[
			turn('run-lead-hi', 'lead', 'hi'),
			turn('run-reply', 'dev', 'ask', {
				parent_run_id: 'run-lead-hi',
			}),
		],
	);

	const reply = page.getByRole('article', { name: 'Team Lead' });

	await expect
		.element(reply.getByText('you', { exact: true }))
		.toBeVisible();
	await expect.element(reply.getByText('Hi, I lead.')).toBeVisible();
	await expect
		.element(
			page
				.getByRole('article', { name: 'You' })
				.getByText('everyone', { exact: true }),
		)
		.toBeVisible();

	const fold = page.getByRole('button', {
		name: /Team worked for 1m 05s · 2 messages between members/,
	});

	await expect.element(fold).toBeVisible();
	await expect
		.element(page.getByText('Send the snapshot.'))
		.not.toBeInTheDocument();
	await fold.click();

	const lines = page.getByRole('list', {
		name: 'Messages between members',
	});

	// "TL → SD: Send the snapshot.", then "SD → TL: …".
	const first = lines.getByRole('listitem').first();

	await expect
		.element(first.getByText('TL', { exact: true }))
		.toBeVisible();
	await expect
		.element(first.getByText('SD', { exact: true }))
		.toBeVisible();
	await expect
		.element(lines.getByText('Send the snapshot.'))
		.toBeVisible();
});

test('the person’s text stays literal; a member’s reply is markdown in its bubble', async () => {
	await shown([
		message('user', null, ['lead'], '**Keep this literal**'),
		message(
			'agent',
			'lead',
			[],
			'## Findings\n\nA **clear** result.',
		),
	]);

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
				.getByRole('article', { name: 'Team Lead' })
				.getByRole('heading', { name: 'Findings' }),
		)
		.toBeVisible();
});

test('a turn that ended with nothing posted shows under the message it answers', async () => {
	await shown(
		[message('hi', null, ['dev'], 'Build it')],
		[turn('run-1', 'dev', 'hi', { status: 'failed' })],
	);

	const status = page.getByRole('status');

	await expect
		.element(
			status.getByText('SvelteKit Developer failed without replying'),
		)
		.toBeVisible();
	await expect
		.element(status.getByRole('link'))
		.toHaveAttribute('href', '/runs/run-1');
});

test('links a reply to its run, its files and the room its turn opened', async () => {
	await shown([
		message('report', 'lead', [], 'Asked in a room of our own.', {
			opened_room: { id: 'side', subject: 'Queue check' },
			artifacts: [
				{ id: 'file-1', name: 'report.csv', run_id: 'run-report' },
			],
		}),
	]);

	await expect
		.element(
			page.getByRole('link', { name: 'Opened room: Queue check' }),
		)
		.toHaveAttribute('href', '/factories/f/threads/side');
	await expect
		.element(page.getByRole('link', { name: 'View run' }))
		.toHaveAttribute('href', '/runs/run-report');
	await expect
		.element(
			page.getByRole('link', { name: 'View artifact: report.csv' }),
		)
		.toHaveAttribute('href', '/runs/run-report/files/file-1');
});
