import type { FactoryStarterMember } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	add_member,
	free_name,
	make_lead,
	member_tools,
	move_member,
	remove_member,
} from './team.js';

const member = (
	name: string,
	role: FactoryStarterMember['role'] = 'member',
): FactoryStarterMember => ({
	role,
	name,
	instructions: `${name} instructions`,
	responsibilities: `${name} work`,
	model_id: 'm',
	allowed_tools: [],
});

const team = [
	member('Lead', 'lead'),
	member('Dev'),
	member('Reviewer'),
];

test('a new member gets a name nobody has', () => {
	expect(free_name(team, 'Tester')).toBe('Tester');
	expect(free_name([...team, member('Tester')], 'tester')).toBe(
		'tester 2',
	);
	expect(add_member(team, member('Dev')).at(-1)).toMatchObject({
		role: 'member',
		name: 'Dev 2',
	});
});

test('the lead cannot be removed; a specialist can', () => {
	expect(remove_member(team, 0)).toEqual(team);
	expect(remove_member(team, 1).map((each) => each.name)).toEqual([
		'Lead',
		'Reviewer',
	]);
});

test('making a specialist the lead moves it first and the old lead down', () => {
	expect(
		make_lead(team, 2).map((each) => `${each.role}:${each.name}`),
	).toEqual(['lead:Reviewer', 'member:Lead', 'member:Dev']);
});

test('specialists move among themselves, never above the lead', () => {
	expect(move_member(team, 2, -1).map((each) => each.name)).toEqual([
		'Lead',
		'Reviewer',
		'Dev',
	]);
	expect(move_member(team, 1, -1)).toEqual(team);
	expect(move_member(team, 2, 1)).toEqual(team);
});

test('member tools are those the workspace has', () => {
	expect(
		member_tools(['shell@1', 'web@2', 'mcp_call_tool@1']),
	).toEqual(['shell', 'mcp_call_tool']);
});
