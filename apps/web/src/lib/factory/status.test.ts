import type { FactoryActiveTurn } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	at_time,
	busy_members,
	local_midnight,
	member_state,
	open_questions,
	room_pill,
	short,
	working_count,
} from './status.ts';

const turn = (
	agent_id: string,
	status: FactoryActiveTurn['status'],
	extra: Partial<FactoryActiveTurn> = {},
): FactoryActiveTurn => ({
	run_id: `run-${agent_id}-${status}`,
	agent_id,
	thread_id: 'room',
	subject: 'Build the first version',
	status,
	listening: false,
	queued_at: '2026-11-27T18:00:00Z',
	started_at: status === 'queued' ? null : '2026-11-27T18:01:00Z',
	needs: status === 'needs_input' ? 'Where should builds go?' : null,
	resumes: 0,
	answering: { author_agent_id: null, excerpt: 'Build it' },
	...extra,
});

test('a member waiting for an answer shows that before its other work', () => {
	const status = {
		turns: [turn('dev', 'running'), turn('dev', 'needs_input')],
		asks: [],
	};

	expect(member_state('dev', status)).toEqual({
		kind: 'needs_input',
		run_id: 'run-dev-needs_input',
		thread_id: 'room',
		subject: 'Build the first version',
	});
});

test('a working member says what it answers: the room for the person, else the message', () => {
	const for_person = member_state('dev', {
		turns: [turn('dev', 'running')],
		asks: [],
	});

	const for_lead = member_state('dev', {
		turns: [
			turn('dev', 'running', {
				answering: {
					author_agent_id: 'lead',
					excerpt: 'Please build the task list\nand the store.',
				},
			}),
		],
		asks: [],
	});

	expect(for_person).toMatchObject({
		kind: 'working',
		about: 'Build the first version',
		answering: null,
		started_at: '2026-11-27T18:01:00Z',
	});
	expect(for_lead).toMatchObject({
		answering: 'lead',
		about: 'Please build the task list',
	});
});

test('a queued turn or an open ask is waiting; nothing is idle', () => {
	expect(
		member_state('qa', { turns: [turn('qa', 'queued')], asks: [] }),
	).toEqual({ kind: 'waiting', thread_id: 'room', waiting_on: [] });
	expect(
		member_state('lead', {
			turns: [turn('dev', 'running')],
			asks: [
				{ agent_id: 'lead', thread_id: 'room', waiting_on: ['dev'] },
			],
		}),
	).toEqual({
		kind: 'waiting',
		thread_id: 'room',
		waiting_on: ['dev'],
	});
	expect(member_state('qa', { turns: [], asks: [] })).toEqual({
		kind: 'idle',
	});
});

test('open questions are the waiting turns that asked something', () => {
	const asked = turn('qa', 'needs_input');

	expect(
		open_questions({
			turns: [
				turn('dev', 'running'),
				asked,
				turn('lead', 'needs_input', { needs: null }),
			],
		}),
	).toEqual([asked]);
});

test('a room is waiting, working, answered or nothing', () => {
	const room = {
		thread_id: 'room',
		working: false,
		waiting: 0,
		last: null,
	};

	const last = {
		author_agent_id: 'lead',
		excerpt: 'Done.',
		created_at: '',
	};

	expect(room_pill({ ...room, waiting: 1, working: true })).toBe(
		'waiting',
	);
	expect(room_pill({ ...room, working: true })).toBe('working');
	expect(room_pill({ ...room, last })).toBe('answered');
	expect(
		room_pill({ ...room, last: { ...last, author_agent_id: null } }),
	).toBe(null);
	expect(room_pill(undefined)).toBe(null);
});

test('short keeps the first line and cuts it', () => {
	expect(short('\n  Hello there  \nmore')).toBe('Hello there');
	expect(short('abcdefghij', 6)).toBe('abcde…');
	expect(short('## Delivered\n\n**Done**')).toBe('Delivered');
	expect(short('- `npm test` passed')).toBe('npm test passed');
});

test('local midnight is the start of the day the time falls in', () => {
	const now = new Date(2026, 10, 27, 18, 30);

	expect(new Date(local_midnight(now)).getTime()).toBe(
		new Date(2026, 10, 27).getTime(),
	);
});

test('a time today is hours and minutes; another day adds the date', () => {
	const now = new Date(2026, 10, 27, 18, 30);
	const today = new Date(2026, 10, 27, 9, 5).toISOString();
	const before = new Date(2026, 10, 20, 9, 5).toISOString();

	expect(at_time(before, now)).toContain(at_time(today, now));
	expect(at_time(before, now).length).toBeGreaterThan(
		at_time(today, now).length,
	);
	expect(at_time('not a time', now)).toBe('not a time');
});

test('a strip row tells about its busy members, or its lead when none is', () => {
	const status = {
		turns: [turn('dev', 'running'), turn('qa', 'needs_input')],
		asks: [
			{ agent_id: 'lead', thread_id: 'room', waiting_on: ['dev'] },
		],
	};

	expect(busy_members(['lead', 'dev', 'qa', 'ux'], status)).toEqual([
		'dev',
		'qa',
	]);
	expect(busy_members(['lead', 'ux'], status)).toEqual(['lead']);
	expect(working_count(['lead', 'dev', 'qa'], status)).toBe(1);
});
