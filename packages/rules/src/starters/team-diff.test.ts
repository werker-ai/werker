import { expect, test } from 'vitest';
import { team_diff, type TeamSide } from './team-diff.ts';

const before: TeamSide = {
	teams: [
		{ name: 'Backend', purpose: 'APIs.' },
		{ name: 'Frontend', purpose: 'Pages.' },
	],
	members: [
		{ name: 'Head', role: 'lead' },
		{ name: 'Bea', role: 'team_lead', team: 'Backend' },
		{ name: 'Database Engineer', role: 'member', team: 'Backend' },
		{ name: 'Fay', role: 'team_lead', team: 'Frontend' },
	],
};

const member = (side: TeamSide, name: string) =>
	side.members.find((each) => each.name === name)!;

test('nothing differs between equal sides', () => {
	const diff = team_diff(before, before);

	expect(diff.changes).toEqual([]);
	expect(
		diff.moved(member(before, 'Bea'), member(before, 'Bea')),
	).toEqual([]);
});

test('a renamed team is a name change, and its members do not move', () => {
	const after: TeamSide = {
		teams: [{ name: 'API', purpose: 'APIs.' }, before.teams![1]!],
		members: before.members.map((each) =>
			each.team === 'Backend' ? { ...each, team: 'API' } : each,
		),
	};

	const diff = team_diff(before, after);

	expect(diff.changes).toMatchObject([
		{
			part: { kind: 'team', label: 'API' },
			field: 'name',
			kind: 'changed',
			before: 'Backend',
			after: 'API',
		},
	]);
	expect(
		diff.moved(
			member(before, 'Database Engineer'),
			member(after, 'Database Engineer'),
		),
	).toEqual([]);
});

test('a team added and a team removed', () => {
	const added: TeamSide = {
		teams: [
			...before.teams!,
			{ name: 'Data', purpose: 'Stores it.' },
		],
		members: [
			...before.members,
			{ name: 'Dee', role: 'team_lead', team: 'Data' },
		],
	};

	expect(team_diff(before, added).changes).toMatchObject([
		{
			part: { kind: 'team', label: 'Data' },
			field: 'team',
			kind: 'added',
			after: 'Stores it.',
		},
	]);

	const removed: TeamSide = {
		teams: [before.teams![0]!],
		members: before.members.filter(
			(each) => each.team !== 'Frontend',
		),
	};

	expect(team_diff(before, removed).changes).toMatchObject([
		{
			part: { kind: 'team', label: 'Frontend' },
			field: 'team',
			kind: 'removed',
			before: 'Pages.',
		},
	]);
});

test('a member moved between teams', () => {
	const after: TeamSide = {
		...before,
		members: before.members.map((each) =>
			each.name === 'Database Engineer'
				? { ...each, team: 'Frontend' }
				: each,
		),
	};

	expect(
		team_diff(before, after).moved(
			member(before, 'Database Engineer'),
			member(after, 'Database Engineer'),
		),
	).toMatchObject([
		{
			part: { kind: 'member', label: 'Database Engineer' },
			field: 'team',
			kind: 'changed',
			before: 'Backend',
			after: 'Frontend',
		},
	]);
});

test('a version saved before teams is one team', () => {
	const old: TeamSide = {
		members: [
			{ name: 'Head', role: 'lead' },
			{ name: 'Writer', role: 'member' },
		],
	};

	const now: TeamSide = {
		teams: [{ name: 'Team', purpose: '' }],
		members: [
			{ name: 'Head', role: 'lead' },
			{ name: 'Writer', role: 'member', team: 'Team' },
		],
	};

	const diff = team_diff(old, now);

	expect(diff.changes).toEqual([]);
	expect(
		diff.moved(member(old, 'Writer'), member(now, 'Writer')),
	).toEqual([]);
});
