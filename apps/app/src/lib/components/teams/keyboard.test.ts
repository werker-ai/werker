import type { Board, BoardMember } from '#lib/factory/board/types.js';
import { expect, test } from 'vitest';
import { blocked, pick, step, unmoved } from './keyboard.ts';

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
		member('Writer', 'member', 'a'),
		member('Styler', 'member', 'a'),
		member('Backend Lead', 'team_lead', 'b'),
		...['A', 'B', 'C', 'D'].map((name) =>
			member(name, 'member', 'b'),
		),
	],
};

test('a member is picked up where it is; a lead is not', () => {
	expect(pick(board, 'Styler')).toEqual({
		key: 'Styler',
		from: 'a',
		team: 'a',
		at: 1,
	});
	expect(pick(board, 'Frontend Lead')).toBeUndefined();
});

test('arrows move across teams and places, within the ends', () => {
	const picked = pick(board, 'Writer')!;

	expect(unmoved(board, picked)).toBe(true);

	const right = step(board, picked, 'ArrowRight');

	expect(right).toMatchObject({ team: 'b', at: 0 });
	expect(step(board, right, 'ArrowRight')).toEqual(right);
	expect(step(board, picked, 'ArrowUp').at).toBe(0);
	expect(step(board, picked, 'ArrowDown').at).toBe(1);
	expect(
		step(board, step(board, picked, 'ArrowDown'), 'ArrowDown').at,
	).toBe(1);
});

test('a full team blocks a member from another team', () => {
	const picked = step(board, pick(board, 'Writer')!, 'ArrowRight');

	expect(blocked(board, picked)).toBe(true);
	expect(blocked(board, step(board, picked, 'ArrowLeft'))).toBe(
		false,
	);
});
