import type { FactoryMessage, FactoryTurn } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { member_marks } from './marks.ts';
import { room_messages } from './room-view.ts';

const marks = member_marks([
	{ agent_id: 'lead', name: 'Team Lead' },
	{ agent_id: 'dev', name: 'SvelteKit Developer' },
]);

const message = (
	id: string,
	author_agent_id: string | null,
	recipients: string[],
	run_id: string | null = null,
): FactoryMessage => ({
	id,
	thread_id: 'room',
	author: author_agent_id ? 'agent' : 'user',
	author_agent_id,
	recipients,
	content: id,
	run_id,
	artifacts: [],
	opened_room: null,
	created_at: '2026-11-27T18:00:00Z',
});

const turn = (
	run_id: string,
	agent_id: string,
	status: FactoryTurn['status'],
	listening = false,
): FactoryTurn => ({
	run_id,
	agent_id,
	message_id: 'hi',
	parent_run_id: null,
	continues_run_id: null,
	listening,
	status,
	started_at: null,
	needs: null,
	resumes: 0,
});

test('a message says who it is to: you, everyone or the members', () => {
	const shown = room_messages(
		[
			message('hi', null, ['lead', 'dev']),
			message('only', null, ['dev']),
			message('reply', 'lead', [], 'r1'),
			message('ask', 'lead', ['dev'], 'r1'),
		],
		[],
		marks,
	);

	expect(shown.map((entry) => entry.to)).toEqual([
		'→ everyone',
		'→ SvelteKit Developer',
		'→ you',
		'→ SvelteKit Developer',
	]);
	expect(shown[2]?.member?.mark).toBe('TL');
	expect(shown[3]?.to_marks.map((entry) => entry?.mark)).toEqual([
		'SD',
	]);
});

test('turns that ended with nothing posted show under the message they answer', () => {
	const shown = room_messages(
		[
			message('hi', null, ['lead', 'dev']),
			message('reply', 'lead', [], 'r-lead'),
		],
		[
			turn('r-lead', 'lead', 'done'),
			turn('r-dev', 'dev', 'failed'),
			turn('r-quiet', 'dev', 'done', true),
			turn('r-stopped', 'dev', 'cancelled'),
			turn('r-empty', 'dev', 'done'),
			turn('r-busy', 'dev', 'running'),
		],
		marks,
	);

	expect(
		shown[0]?.ended.map((entry) => [entry.run_id, entry.state]),
	).toEqual([
		['r-dev', 'failed'],
		['r-stopped', 'cancelled'],
		['r-empty', 'empty'],
	]);
});
