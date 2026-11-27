import { describe, expect, test } from 'vitest';
import {
	add_member,
	add_team,
	can_remove_team,
	edit_team,
	make_team_lead,
	move_member,
	remove_member,
	remove_team,
	team_view,
} from './ops.ts';
import type { Board, BoardMember } from './types.ts';

const preset = {
	name: 'Specialist',
	instructions: 'Do the work.',
	responsibilities: 'The work.',
	model_id: 'model',
	allowed_tools: ['shell'],
};

const lead_preset = { ...preset, name: 'Lead', allowed_tools: [] };

const member = (
	name: string,
	role: BoardMember['role'],
	team: string | null,
): BoardMember => ({
	...preset,
	key: name,
	agent_id: null,
	name,
	role,
	team,
});

const one_team: Board = {
	teams: [{ key: 'a', id: null, name: 'Team', purpose: '' }],
	members: [
		member('Head', 'lead', null),
		member('Writer', 'member', 'a'),
		member('Checker', 'member', 'a'),
	],
};

const two_teams: Board = {
	teams: [
		{ key: 'a', id: null, name: 'Frontend', purpose: 'Pages' },
		{ key: 'b', id: null, name: 'Backend', purpose: 'API' },
	],
	members: [
		member('Head', 'lead', null),
		member('Frontend Lead', 'team_lead', 'a'),
		member('Writer', 'member', 'a'),
		member('Backend Lead', 'team_lead', 'b'),
		member('Coder', 'member', 'b'),
	],
};

const shape = (board: Board) =>
	board.members.map(
		(each) => `${each.role}:${each.name}@${each.team ?? '-'}`,
	);

describe('add_team', () => {
	test('from one team to two, both teams get a lead', () => {
		const next = add_team(
			one_team,
			{ name: 'QA', purpose: ' Checks ' },
			lead_preset,
		);

		expect(next.teams.map((team) => team.name)).toEqual([
			'Team',
			'QA',
		]);
		expect(next.teams[1]?.purpose).toBe('Checks');
		expect(shape(next)).toEqual([
			'lead:Head@-',
			'team_lead:Team Lead@a',
			'member:Writer@a',
			'member:Checker@a',
			`team_lead:QA Lead@${next.teams[1]?.key}`,
		]);
	});

	test('a third team comes with only its own lead', () => {
		const next = add_team(
			two_teams,
			{ name: 'QA', purpose: '' },
			lead_preset,
		);

		expect(
			next.members.filter((each) => each.role === 'team_lead'),
		).toHaveLength(3);
	});

	test('no fifth team', () => {
		let board = two_teams;

		for (const name of ['C', 'D', 'E'])
			board = add_team(board, { name, purpose: '' }, lead_preset);

		expect(board.teams).toHaveLength(4);
	});
});

describe('remove_team', () => {
	test('a starter drops the team with its members, and one team left has no team lead', () => {
		const next = remove_team(two_teams, 'b', 'starter');

		expect(next.teams.map((team) => team.key)).toEqual(['a']);
		expect(shape(next)).toEqual([
			'lead:Head@-',
			'member:Frontend Lead@a',
			'member:Writer@a',
		]);
	});

	test('a factory removes only a team with no members; its lead joins the first team left', () => {
		expect(can_remove_team(two_teams, 'b', 'factory')).toBe(false);

		const emptied = move_member(two_teams, 'Coder', 'a', 9);
		const next = remove_team(emptied, 'b', 'factory');

		expect(shape(next)).toEqual([
			'lead:Head@-',
			'member:Frontend Lead@a',
			'member:Writer@a',
			'member:Coder@a',
			'member:Backend Lead@a',
		]);
	});

	test('the last team cannot go', () => {
		expect(remove_team(one_team, 'a', 'starter').teams).toHaveLength(
			1,
		);
	});
});

test('edit_team renames and changes the purpose', () => {
	const next = edit_team(two_teams, 'b', {
		name: ' API ',
		purpose: 'Orders',
	});

	expect(next.teams[1]).toMatchObject({
		name: 'API',
		purpose: 'Orders',
	});
});

describe('move_member', () => {
	test('into another team at a place', () => {
		const next = move_member(two_teams, 'Writer', 'b', 0);

		expect(shape(next)).toEqual([
			'lead:Head@-',
			'team_lead:Frontend Lead@a',
			'team_lead:Backend Lead@b',
			'member:Writer@b',
			'member:Coder@b',
		]);
	});

	test('within a team', () => {
		const next = move_member(one_team, 'Checker', 'a', 0);

		expect(
			team_view(next, 'a').members.map((each) => each.name),
		).toEqual(['Checker', 'Writer']);
	});

	test('a lead does not move', () => {
		expect(
			shape(move_member(two_teams, 'Backend Lead', 'a', 0)),
		).toEqual(shape(two_teams));
	});
});

describe('make_team_lead', () => {
	test('with teams, the member leads its team and the old lead joins it', () => {
		const next = make_team_lead(two_teams, 'Coder');

		expect(shape(next).slice(3)).toEqual([
			'team_lead:Coder@b',
			'member:Backend Lead@b',
		]);
	});

	test('with one team, the member becomes the factory lead', () => {
		const next = make_team_lead(one_team, 'Checker');

		expect(shape(next)).toEqual([
			'lead:Checker@a',
			'member:Head@a',
			'member:Writer@a',
		]);
	});
});

test('add_member adds from the preset unless the team is full', () => {
	let board = add_member(two_teams, 'b', preset);

	expect(
		team_view(board, 'b').members.map((each) => each.name),
	).toEqual(['Coder', 'Specialist']);

	for (let count = 0; count < 5; count++)
		board = add_member(board, 'b', preset);

	expect(team_view(board, 'b').members).toHaveLength(4);
});

test('remove_member keeps leads', () => {
	expect(shape(remove_member(two_teams, 'Frontend Lead'))).toEqual(
		shape(two_teams),
	);
	expect(remove_member(two_teams, 'Writer').members).toHaveLength(4);
});
