import type { Factory } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	board_marks,
	board_presets,
	factory_board,
	factory_plan,
	starter_board,
	starter_plan,
} from './convert.ts';
import { add_member, add_team } from './ops.ts';

const fields = {
	instructions: 'Work.',
	responsibilities: 'Things.',
	model_id: 'model',
	allowed_tools: ['shell'],
};

test('a starter round-trips through the board, members naming their team', () => {
	const board = starter_board(
		[
			{ name: 'Frontend', purpose: 'Pages' },
			{ name: 'Backend', purpose: 'API' },
		],
		[
			{
				...fields,
				role: 'team_lead',
				name: 'Backend Lead',
				team: 'backend',
			},
			{ ...fields, role: 'lead', name: 'Head' },
			{ ...fields, role: 'member', name: 'Writer' },
			{
				...fields,
				role: 'team_lead',
				name: 'Frontend Lead',
				team: 'Frontend',
			},
		],
	);

	const plan = starter_plan(board);

	expect(plan.teams).toEqual([
		{ name: 'Frontend', purpose: 'Pages' },
		{ name: 'Backend', purpose: 'API' },
	]);
	expect(
		plan.members.map(
			(each) => `${each.role}:${each.name}@${each.team}`,
		),
	).toEqual([
		'lead:Head@undefined',
		'team_lead:Frontend Lead@Frontend',
		'member:Writer@Frontend',
		'team_lead:Backend Lead@Backend',
	]);
});

const factory: Factory = {
	id: 'f1',
	name: 'Shop',
	description: '',
	brief: null,
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	starter: null,
	teams: [{ id: 't1', name: 'Team', purpose: '', position: 0 }],
	members: [
		{
			...fields,
			id: 'm1',
			agent_id: 'a1',
			name: 'Head',
			role: 'lead',
			team_id: null,
		},
		{
			...fields,
			id: 'm2',
			agent_id: 'a2',
			name: 'Writer',
			role: 'member',
			team_id: 't1',
		},
	],
};

test('a factory saves existing members by ID and new ones whole, with team indexes', () => {
	const board = add_member(
		add_team(
			factory_board(factory),
			{ name: 'QA', purpose: '' },
			{
				...fields,
				name: 'Lead',
			},
		),
		't1',
		{ ...fields, name: 'Specialist' },
	);

	const plan = factory_plan(board);

	expect(plan.teams).toEqual([
		{ id: 't1', name: 'Team', purpose: '' },
		{ id: null, name: 'QA', purpose: '' },
	]);
	expect(
		plan.members.map((each) => [each.agent_id, each.role, each.team]),
	).toEqual([
		['a1', 'lead', null],
		[null, 'team_lead', 0],
		['a2', 'member', 0],
		[null, 'member', 0],
		[null, 'team_lead', 1],
	]);
	expect(plan.members[1]).toMatchObject({
		name: 'Team Lead',
		model_id: 'model',
	});
});

test('new members start as the default team’s lead and first specialist', () => {
	const team = {
		members: [
			{
				role: 'lead' as const,
				name: 'Lead',
				...fields,
				model_id: 'gone',
				allowed_tools: [],
			},
			{
				role: 'member' as const,
				name: 'Coder',
				...fields,
				allowed_tools: ['shell', 'browser'],
			},
			{ role: 'member' as const, name: 'Second', ...fields },
		],
	};

	const presets = board_presets(
		team,
		'fallback',
		['model'],
		['shell'],
	);

	expect(presets.lead).toMatchObject({
		name: 'Lead',
		model_id: 'fallback',
		allowed_tools: [],
	});
	expect(presets.member).toMatchObject({
		name: 'Coder',
		model_id: 'model',
		allowed_tools: ['shell'],
	});
	expect(
		board_presets(undefined, 'm', ['m'], []).member,
	).toMatchObject({ name: '', model_id: 'm' });
});

test('marks colour by team with two teams', () => {
	const marks = board_marks(
		add_team(
			factory_board(factory),
			{ name: 'QA', purpose: '' },
			{
				...fields,
				name: 'Lead',
			},
		),
	);

	expect(marks.get('a1')?.tone.mark).toBe(
		'bg-primary text-primary-foreground',
	);
	expect(marks.get('a2')?.tone.mark).toBe(
		'bg-chart-1 text-background',
	);
});
