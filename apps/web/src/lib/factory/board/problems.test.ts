import { expect, test } from 'vitest';
import { board_problems } from './problems.ts';
import type { Board, BoardMember } from './types.ts';

const member = (
	name: string,
	role: BoardMember['role'],
	team: string | null,
): BoardMember => ({
	key: name,
	agent_id: null,
	name,
	role,
	team,
	instructions: '',
	responsibilities: '',
	model_id: 'model',
	allowed_tools: [],
});

const board: Board = {
	teams: [
		{ key: 'a', id: null, name: 'Frontend', purpose: '' },
		{ key: 'b', id: null, name: 'Backend', purpose: '' },
	],
	members: [
		member('Head', 'lead', null),
		member('Frontend Lead', 'team_lead', 'a'),
		member('Backend Lead', 'team_lead', 'b'),
	],
};

test('a board that can stand has no problems', () => {
	expect(board_problems(board)).toEqual([]);
});

test('names: empty, taken and reserved', () => {
	expect(
		board_problems({
			...board,
			teams: [
				{ key: 'a', id: null, name: 'All', purpose: '' },
				{ key: 'b', id: null, name: ' ', purpose: '' },
			],
		}),
	).toEqual([
		'A team cannot be called "All": @all already means something in a room.',
		'Each team needs a name.',
	]);

	expect(
		board_problems({
			...board,
			teams: [
				{ key: 'a', id: null, name: 'Data', purpose: '' },
				{ key: 'b', id: null, name: 'data', purpose: '' },
			],
		})[0],
	).toBe('Two teams are called "data": give each its own name.');
});

test('a team of several without its lead, or too full', () => {
	const members = [
		...board.members.filter((each) => each.name !== 'Backend Lead'),
		...['A', 'B', 'C', 'D', 'E'].map((name) =>
			member(name, 'member', 'a'),
		),
	];

	expect(board_problems({ ...board, members })).toEqual([
		'Frontend has 5 members; a team has at most 4 besides its lead. Move one to another team or remove it.',
		'Backend needs a lead: make one of its members its lead.',
	]);
});

test('one team needs a member besides the lead', () => {
	expect(
		board_problems({
			teams: [board.teams[0]!],
			members: [member('Head', 'lead', null)],
		}),
	).toEqual(['The team needs at least one member besides the lead.']);
});
