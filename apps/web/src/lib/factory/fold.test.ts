import { expect, test } from 'vitest';
import {
	room_feed,
	type FoldMessage,
	type FoldTurn,
} from './fold.ts';

let clock = 0;

function message(
	id: string,
	author_agent_id: string | null,
	recipients: string[] = [],
	run_id: string | null = null,
): FoldMessage {
	clock += 1;

	return {
		id,
		author: author_agent_id ? 'agent' : 'user',
		author_agent_id,
		recipients,
		run_id,
		created_at: `2026-11-27T18:00:${String(clock).padStart(2, '0')}Z`,
	};
}

const turn = (
	run_id: string,
	message_id: string,
	continues_run_id: string | null = null,
): FoldTurn => ({ run_id, message_id, continues_run_id });

const shape = (items: ReturnType<typeof room_feed>) =>
	items.map((item) =>
		item.kind === 'message'
			? item.message.id
			: item.messages.map((entry) => entry.id),
	);

test('replies to the person show; asks and replies between members fold into one line', () => {
	const messages = [
		message('hi', null, ['lead', 'dev']),
		message('lead-hi', 'lead', [], 'r-lead'),
		message('dev-hi', 'dev', [], 'r-dev'),
		message('ask', 'lead', ['dev'], 'r-lead'),
		message('dev-reply', 'dev', ['lead'], 'r-dev-2'),
		message('report', 'lead', [], 'r-lead-2'),
	];

	const turns = [
		turn('r-lead', 'hi'),
		turn('r-dev', 'hi'),
		turn('r-dev-2', 'ask'),
		turn('r-lead-2', 'dev-reply', 'r-lead'),
	];

	expect(shape(room_feed(messages, turns))).toEqual([
		'hi',
		'lead-hi',
		'dev-hi',
		['ask', 'dev-reply'],
		'report',
	]);
});

test('a follow-up two turns down the chain that reports back is not folded', () => {
	const messages = [
		message('ask-me', null, ['qa']),
		message('qa-ask', 'qa', ['lead'], 'r-qa'),
		message('lead-reply', 'lead', ['qa'], 'r-lead'),
		message('qa-ask-again', 'qa', ['dev'], 'r-qa-2'),
		message('dev-reply', 'dev', ['qa'], 'r-dev'),
		message('qa-final', 'qa', [], 'r-qa-3'),
	];

	const turns = [
		turn('r-qa', 'ask-me'),
		turn('r-lead', 'qa-ask'),
		turn('r-qa-2', 'lead-reply', 'r-qa'),
		turn('r-dev', 'qa-ask-again'),
		turn('r-qa-3', 'dev-reply', 'r-qa-2'),
	];

	const items = room_feed(messages, turns);

	expect(shape(items)).toEqual([
		'ask-me',
		['qa-ask', 'lead-reply', 'qa-ask-again', 'dev-reply'],
		'qa-final',
	]);
	expect(items[1]).toMatchObject({
		started_at: messages[0]!.created_at,
		ended_at: messages[4]!.created_at,
		authors: ['qa', 'lead', 'dev'],
	});
});

test('a member reading along who speaks up on an ask is between members', () => {
	const messages = [
		message('go', null, ['lead']),
		message('ask', 'lead', ['dev'], 'r-lead'),
		message('aside', 'qa', [], 'r-qa'),
		message('done', 'lead', [], 'r-lead-2'),
	];

	const turns = [
		turn('r-lead', 'go'),
		turn('r-qa', 'ask'),
		turn('r-lead-2', 'ask', 'r-lead'),
	];

	expect(shape(room_feed(messages, turns))).toEqual([
		'go',
		['ask', 'aside'],
		'done',
	]);
});

test('a fold before any message of the person starts at its first message', () => {
	const messages = [message('ask', 'lead', ['dev'], 'r-lead')];

	expect(room_feed(messages, [])).toEqual([
		{
			kind: 'fold',
			id: 'ask',
			messages,
			started_at: messages[0]!.created_at,
			ended_at: messages[0]!.created_at,
			authors: ['lead'],
		},
	]);
});

test('a member message without its turn shows when it addresses nobody', () => {
	const messages = [message('note', 'lead', [], 'gone')];

	expect(shape(room_feed(messages, []))).toEqual(['note']);
});

test('messages between leads of different teams fold like any between members', () => {
	const messages = [
		message('task', null, ['fe-lead']),
		message('fe-ack', 'fe-lead', [], 'r-fe'),
		message('ask-be', 'fe-lead', ['be-lead'], 'r-fe'),
		message('be-answer', 'be-lead', [], 'r-be'),
		message('ask-factory', 'be-lead', ['factory-lead'], 'r-be'),
		message('factory-reply', 'factory-lead', ['be-lead'], 'r-head'),
		message('fe-report', 'fe-lead', [], 'r-fe-2'),
	];

	const turns = [
		turn('r-fe', 'task'),
		turn('r-be', 'ask-be'),
		turn('r-head', 'ask-factory'),
		turn('r-fe-2', 'be-answer', 'r-fe'),
	];

	expect(shape(room_feed(messages, turns))).toEqual([
		'task',
		'fe-ack',
		['ask-be', 'be-answer', 'ask-factory', 'factory-reply'],
		'fe-report',
	]);
});
