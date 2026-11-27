import { expect, test } from 'vitest';
import {
	mention_handle,
	mentioned_members,
	with_new_mentions,
} from './mentions.ts';

const members = [
	{ id: 'l', name: 'Factory lead', role: 'lead' },
	{ id: 'a', name: 'Specialist A', role: 'member' },
	{ id: 'b', name: 'Bo', role: 'member' },
];

test('a handle is the name with spaces as hyphens, in lower case', () => {
	expect(mention_handle(' Specialist  A ')).toBe('specialist-a');
});

test('mentions name members by handle, whatever the case', () => {
	expect(
		mentioned_members('@Specialist-A and @bo, look at this', members),
	).toEqual(['a', 'b']);
	expect(mentioned_members('(@Factory-Lead)', members)).toEqual([
		'l',
	]);
});

test('@lead is the lead, and @all or @everyone the whole team', () => {
	expect(mentioned_members('@lead thoughts?', members)).toEqual([
		'l',
	]);
	expect(mentioned_members('@all ping', members)).toEqual([
		'l',
		'a',
		'b',
	]);
	expect(mentioned_members('ping @everyone', members)).toEqual([
		'l',
		'a',
		'b',
	]);
});

test('an email address or an unknown handle mentions nobody', () => {
	expect(mentioned_members('mail bo@example.com', members)).toEqual(
		[],
	);
	expect(mentioned_members('@nobody here', members)).toEqual([]);
	expect(mentioned_members('@Specialist', members)).toEqual([]);
});

test('new mentions are added in team order; removed ones stay addressed', () => {
	expect(with_new_mentions(['b'], [], ['l'], members)).toEqual([
		'l',
		'b',
	]);
	expect(with_new_mentions(['l', 'b'], ['l'], [], members)).toEqual([
		'l',
		'b',
	]);
	expect(with_new_mentions(['l'], ['l'], ['l'], members)).toEqual([
		'l',
	]);
});

test('with a team room scope, @backend goes to its lead, @all to the room and @factory to the factory lead', async () => {
	const { room_mentions } = await import('./factory/teams.ts');

	const shape = {
		teams: [
			{ id: 'fe', name: 'Frontend' },
			{ id: 'be', name: 'Backend' },
		],
		members: [
			{
				agent_id: 'h',
				name: 'Factory Lead',
				role: 'lead',
				team_id: null,
			},
			{
				agent_id: 'f',
				name: 'Frontend Lead',
				role: 'team_lead',
				team_id: 'fe',
			},
			{ agent_id: 'd', name: 'Dev', role: 'member', team_id: 'fe' },
			{
				agent_id: 'b',
				name: 'Backend Lead',
				role: 'team_lead',
				team_id: 'be',
			},
		],
	};

	const people = shape.members.map((member) => ({
		id: member.agent_id,
		name: member.name,
		role: member.role,
	}));

	const scope = room_mentions(shape, 'fe');

	expect(mentioned_members('ask @backend', people, scope)).toEqual([
		'b',
	]);
	expect(mentioned_members('@all go', people, scope)).toEqual([
		'f',
		'd',
	]);
	expect(mentioned_members('@lead?', people, scope)).toEqual(['f']);
	expect(mentioned_members('@factory fyi', people, scope)).toEqual([
		'h',
	]);
	expect(
		mentioned_members('@all', people, room_mentions(shape, null)),
	).toEqual(['h', 'f', 'b']);
});
