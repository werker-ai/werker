import { expect, test } from 'vitest';
import {
	ask_refusal,
	mention_handle,
	mentioned_ids,
	room_mentions,
	room_readers,
	room_team,
	type ShapeMember,
	type TeamShape,
} from './shape.ts';

const member = (
	agent_id: string,
	name: string,
	role: ShapeMember['role'],
	team_id: string | null,
): ShapeMember => ({ agent_id, name, role, team_id });

/** A head, Backend (lead Bea, member Bob) and Frontend (lead Fay, member Fred). */
const factory: TeamShape = {
	teams: [
		{ id: 'be', name: 'Backend' },
		{ id: 'fe', name: 'Front End' },
	],
	members: [
		member('head', 'Head', 'lead', null),
		member('bea', 'Bea', 'team_lead', 'be'),
		member('bob', 'Bob', 'member', 'be'),
		member('fay', 'Fay', 'team_lead', 'fe'),
		member('fred', 'Fred', 'member', 'fe'),
	],
};

const one_team: TeamShape = {
	teams: [{ id: 'team', name: 'Team' }],
	members: [
		member('head', 'Head', 'lead', null),
		member('ann', 'Ann', 'member', 'team'),
		member('al', 'Al', 'member', 'team'),
	],
};

test('who may ask whom with several teams', () => {
	const may = (from: string, to: string) =>
		ask_refusal(factory, from, to) === null;

	// The factory lead asks team leads only.
	expect(may('head', 'bea')).toBe(true);
	expect(may('head', 'fay')).toBe(true);
	expect(may('head', 'bob')).toBe(false);
	// A team lead asks its members, the factory lead and other leads.
	expect(may('bea', 'bob')).toBe(true);
	expect(may('bea', 'head')).toBe(true);
	expect(may('bea', 'fay')).toBe(true);
	expect(may('bea', 'fred')).toBe(false);
	// A member asks its own team only.
	expect(may('bob', 'bea')).toBe(true);
	expect(may('bob', 'head')).toBe(false);
	expect(may('bob', 'fay')).toBe(false);
	expect(may('bob', 'fred')).toBe(false);
	// Nobody asks themselves.
	expect(may('bea', 'bea')).toBe(false);
	expect(ask_refusal(factory, 'head', 'bob')).toContain(
		'ask Bea (bea)',
	);
});

test('with one team anyone asks anyone', () => {
	expect(ask_refusal(one_team, 'ann', 'al')).toBeNull();
	expect(ask_refusal(one_team, 'ann', 'head')).toBeNull();
	expect(ask_refusal(one_team, 'head', 'al')).toBeNull();
});

test('a room belongs to the team everyone in it is in, else the leads', () => {
	expect(room_team(factory, ['bea', 'bob'])).toBe('be');
	expect(room_team(factory, ['bob', 'fred'])).toBeNull();
	expect(room_team(factory, ['head', 'bea'])).toBeNull();
	expect(room_team(one_team, ['head', 'ann'])).toBe('team');
});

test('only a room’s own team, or the leads, read along', () => {
	const everyone = ['head', 'bea', 'bob', 'fay', 'fred'];

	expect(room_readers(factory, 'be', everyone)).toEqual([
		'bea',
		'bob',
	]);
	expect(room_readers(factory, null, everyone)).toEqual([
		'head',
		'bea',
		'fay',
	]);
	expect(room_readers(one_team, 'team', ['head', 'al'])).toEqual([
		'head',
		'al',
	]);
});

test('room mentions mean the room’s lead, team and the teams by their leads', () => {
	expect(room_mentions(factory, 'be')).toEqual({
		lead: 'bea',
		all: ['bea', 'bob'],
		factory: 'head',
		teams: [
			{
				team_id: 'be',
				name: 'Backend',
				handle: 'backend',
				lead_agent_id: 'bea',
				lead_name: 'Bea',
			},
			{
				team_id: 'fe',
				name: 'Front End',
				handle: 'front-end',
				lead_agent_id: 'fay',
				lead_name: 'Fay',
			},
		],
	});
	expect(room_mentions(factory, null)).toMatchObject({
		lead: 'head',
		all: ['head', 'bea', 'fay'],
	});
	expect(room_mentions(one_team, 'team')).toEqual({
		lead: 'head',
		all: ['head', 'ann', 'al'],
		factory: null,
		teams: [],
	});
});

test('mentioned_ids reads members, teams and the room-wide handles', () => {
	expect(
		mentioned_ids('@backend can you look?', factory, null),
	).toEqual(['bea']);
	expect(mentioned_ids('@front-end and @Bob', factory, 'be')).toEqual(
		['bob', 'fay'],
	);
	expect(mentioned_ids('@lead please', factory, 'fe')).toEqual([
		'fay',
	]);
	expect(mentioned_ids('@all hello', factory, 'be')).toEqual([
		'bea',
		'bob',
	]);
	expect(mentioned_ids('@everyone', factory, null)).toEqual([
		'head',
		'bea',
		'fay',
	]);
	expect(mentioned_ids('(@factory)', factory, 'be')).toEqual([
		'head',
	]);
	expect(mentioned_ids('mail me@backend', factory, null)).toEqual([]);
	// One team: as before teams.
	expect(mentioned_ids('@all', one_team, 'team')).toEqual([
		'head',
		'ann',
		'al',
	]);
	expect(mentioned_ids('@lead @factory', one_team, 'team')).toEqual([
		'head',
	]);
});

test('a handle is the name with spaces as hyphens, in lower case', () => {
	expect(mention_handle(' Specialist  A ')).toBe('specialist-a');
});
