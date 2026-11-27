import { expect, test } from 'vitest';
import { team_plan_problems, type PlanMember } from './limits.ts';

const lead: PlanMember = { name: 'Head', role: 'lead' };

const team = (name: string, size: number): PlanMember[] => [
	{ name: `${name} Lead`, role: 'team_lead', team: name },
	...Array.from({ length: size }, (_, at) => ({
		name: `${name} ${at + 1}`,
		role: 'member' as const,
		team: name,
	})),
];

const teams = (...names: string[]) =>
	names.map((name) => ({ name, purpose: '' }));

test('a plan within the limits has no problems', () => {
	expect(
		team_plan_problems({
			teams: teams('Backend', 'Frontend'),
			members: [lead, ...team('Backend', 4), ...team('Frontend', 1)],
		}),
	).toEqual([]);
	expect(
		team_plan_problems({
			teams: teams('Team'),
			members: [lead, { name: 'Writer', role: 'member' }],
		}),
	).toEqual([]);
});

test('five teams are refused', () => {
	const names = ['A1', 'B2', 'C3', 'D4', 'E5'];

	expect(
		team_plan_problems({
			teams: teams(...names),
			members: [lead, ...names.flatMap((name) => team(name, 1))],
		}),
	).toContainEqual(expect.stringContaining('at most 4 teams'));
});

test('five members besides the lead in a team are refused', () => {
	expect(
		team_plan_problems({
			teams: teams('Backend', 'Frontend'),
			members: [lead, ...team('Backend', 5), ...team('Frontend', 1)],
		}),
	).toContainEqual(expect.stringContaining('Backend has 5 members'));
});

test('one team cannot have a team lead: the factory lead leads it', () => {
	expect(
		team_plan_problems({
			teams: teams('Team'),
			members: [lead, ...team('Team', 1)],
		}),
	).toContainEqual(expect.stringContaining('cannot be a team lead'));
});

test('with several teams each needs exactly one lead', () => {
	const [, ...frontend_members] = team('Frontend', 2);

	expect(
		team_plan_problems({
			teams: teams('Backend', 'Frontend'),
			members: [lead, ...team('Backend', 1), ...frontend_members],
		}),
	).toContainEqual(
		'Frontend needs a lead: make one of its members its lead.',
	);
	expect(
		team_plan_problems({
			teams: teams('Backend', 'Frontend'),
			members: [
				lead,
				...team('Backend', 1),
				...team('Frontend', 1),
				{ name: 'Second', role: 'team_lead', team: 'Frontend' },
			],
		}),
	).toContainEqual('Frontend has 2 leads; a team has one.');
});

test('team names must differ and not be a reserved mention', () => {
	expect(
		team_plan_problems({
			teams: teams('Backend', 'backend'),
			members: [lead, ...team('Backend', 1)],
		}),
	).toContainEqual(expect.stringContaining('Two teams are called'));

	for (const reserved of ['All', 'lead', 'Factory', 'everyone'])
		expect(
			team_plan_problems({
				teams: teams('Backend', reserved),
				members: [lead, ...team('Backend', 1), ...team(reserved, 1)],
			}),
		).toContainEqual(expect.stringContaining('cannot be called'));
});

test('a plan without exactly one factory lead is refused', () => {
	expect(
		team_plan_problems({
			teams: teams('Team'),
			members: [{ name: 'Writer', role: 'member' }],
		}),
	).toContainEqual('A factory needs exactly one factory lead.');
});
