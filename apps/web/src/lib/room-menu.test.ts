import { expect, test } from 'vitest';
import { member_groups, room_command_groups } from './room-menu.ts';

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
