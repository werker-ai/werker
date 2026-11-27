import { expect, test } from 'vitest';
import { room_mentions, type TeamShape } from './factory/teams.ts';
import {
	member_groups,
	member_handles,
	room_command_groups,
} from './room-menu.ts';

const members = [
	{ id: 'a', name: 'Team Lead', role: 'lead' },
	{ id: 'b', name: 'Scout', role: 'member' },
];

test('the @ menu lists each member, then the lead and everyone', () => {
	const [group] = member_groups(members);

	expect(
		group?.options.map((option) => [option.label, option.hint]),
	).toEqual([
		['Team Lead', '@team-lead'],
		['Scout', '@scout'],
		['The lead', '@lead'],
		['Everyone', '@all'],
	]);
	expect(
		group?.options.every((option) => option.action === 'mention'),
	).toBe(true);
});

test('a team without a lead has no @lead, and no members no menu', () => {
	const [group] = member_groups([{ id: 'b', name: 'Scout' }]);

	expect(group?.options.map((option) => option.handle)).toEqual([
		'scout',
		'all',
	]);
	expect(member_groups([])).toEqual([]);
});

test('the / menu offers only what the composer can do', () => {
	expect(
		room_command_groups({ status: true, stop: true })[0]?.options.map(
			(option) => option.label,
		),
	).toEqual(['/status', '/stop']);
	expect(
		room_command_groups({
			status: true,
			stop: false,
		})[0]?.options.map((option) => option.action),
	).toEqual(['status']);
	expect(room_command_groups({ status: false, stop: false })).toEqual(
		[],
	);
});

const shape: TeamShape = {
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
		{
			agent_id: 'd',
			name: 'Storefront Developer',
			role: 'member',
			team_id: 'fe',
		},
		{
			agent_id: 'b',
			name: 'Backend Lead',
			role: 'team_lead',
			team_id: 'be',
		},
		{
			agent_id: 'o',
			name: 'Orders Developer',
			role: 'member',
			team_id: 'be',
		},
	],
};

const all_members = shape.members.map((member) => ({
	id: member.agent_id,
	name: member.name,
	role: member.role,
}));

test('in a team room the @ menu lists the team, then the teams, then @lead, @all and @factory', () => {
	const groups = member_groups(
		all_members,
		room_mentions(shape, 'fe'),
	);

	expect(
		groups.map((group) => [
			group.heading,
			group.options.map((option) => option.handle),
		]),
	).toEqual([
		['Members', ['frontend-lead', 'storefront-developer']],
		['Teams', ['frontend', 'backend']],
		['This room', ['lead', 'all', 'factory']],
	]);
	expect(groups[1]?.options[1]?.hint).toBe(
		'@backend · via Backend Lead',
	);
});

test('with teams the badges know each team and @factory', () => {
	expect(
		member_handles(all_members, room_mentions(shape, 'fe')),
	).toEqual(
		expect.arrayContaining([
			'frontend',
			'backend',
			'factory',
			'lead',
		]),
	);
	expect(member_handles(all_members)).not.toContain('factory');
});
