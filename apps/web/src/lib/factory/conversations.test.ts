import type {
	FactoryRoomState,
	FactoryThread,
} from '@werkerai/domain';
import { expect, test } from 'vitest';
import { conversation_groups } from './conversations.ts';

const thread = (
	id: string,
	status: FactoryThread['status'] = 'open',
): FactoryThread => ({
	id,
	factory_id: 'factory',
	subject: id,
	status,
	team_id: null,
	created_at: '2026-11-30T10:00:00Z',
});

const room = (
	thread_id: string,
	state: Partial<FactoryRoomState>,
): [string, FactoryRoomState] => [
	thread_id,
	{ thread_id, working: false, waiting: 0, last: null, ...state },
];

test('what waits for the person comes first, then what is worked on, newest first', () => {
	const groups = conversation_groups(
		[
			thread('old'),
			thread('asks'),
			thread('new'),
			thread('busy'),
			thread('put away', 'archived'),
		],
		new Map([
			room('asks', { waiting: 1, working: true }),
			room('busy', { working: true }),
			room('put away', { working: true }),
		]),
	);

	expect(
		groups.map(({ kind, threads }) => [
			kind,
			threads.map(({ id }) => id),
		]),
	).toEqual([
		['waiting', ['asks']],
		['working', ['busy']],
		['earlier', ['put away', 'new', 'old']],
	]);
});

test('an empty group is left out', () => {
	expect(conversation_groups([], new Map())).toEqual([]);
	expect(
		conversation_groups([thread('one')], new Map()).map(
			({ kind }) => kind,
		),
	).toEqual(['earlier']);
});
