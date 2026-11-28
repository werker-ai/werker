import type {
	Factory,
	FactoryMember,
	FactoryStarterContent,
} from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	factory_content,
	factory_image_problems,
	plan_factory_change,
	settle_factory_proposal,
} from './factory.ts';

const member = (
	name: string,
	role: FactoryMember['role'],
	team_id: string | null,
	extra: Partial<FactoryMember> = {},
): FactoryMember => ({
	id: `m-${name}`,
	agent_id: `a-${name}`,
	name,
	instructions: `Be ${name}.`,
	role,
	team_id,
	responsibilities: `${name}'s work.`,
	model_id: 'small',
	allowed_tools: [],
	...extra,
});

const factory: Factory = {
	id: 'f',
	name: 'Shop',
	description: 'Builds a shop.',
	brief: null,
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	starter: null,
	teams: [{ id: 't1', name: 'Team', purpose: '', position: 0 }],
	members: [
		member('Lead', 'lead', null),
		member('Writer', 'member', 't1'),
		member('Analyst', 'member', 't1', {
			allowed_tools: ['shell'],
			sandbox_image: 'python:3.13-slim',
		}),
	],
	former_members: [],
};

const images = [
	{ image: 'node:22', is_default: true, contents: 'node' },
	{
		image: 'python:3.13-slim',
		is_default: false,
		contents: 'python',
	},
];

const offer = { models: ['small', 'large'], tools: ['shell'] };

const content_member = (
	content: FactoryStarterContent,
	name: string,
) => content.members.find((item) => item.name === name)!;

test('a factory is read as a starter with each member’s image', () => {
	const content = factory_content(factory);

	expect(content.teams).toEqual([{ name: 'Team', purpose: '' }]);
	expect(content.members.map((item) => item.name)).toEqual([
		'Lead',
		'Writer',
		'Analyst',
	]);
	expect(content_member(content, 'Analyst').sandbox_image).toBe(
		'python:3.13-slim',
	);
	expect(content_member(content, 'Writer').sandbox_image).toBeNull();
});

test('a proposal keeps, renames, adds and removes members against the factory’s rows', () => {
	const content = factory_content(factory);

	const proposal: FactoryStarterContent = {
		...content,
		turn_limit: 12,
		members: [
			content.members[0]!,
			// The writer renamed: matched by its place among members.
			{ ...content_member(content, 'Writer'), name: 'Copywriter' },
			{
				...content_member(content, 'Writer'),
				name: 'Reviewer',
				instructions: 'Review.',
			},
		].map((item) => ({ ...item })),
	};

	// The analyst is left out: the writer became Copywriter, Reviewer is new.
	proposal.members[1] = {
		...proposal.members[1]!,
		name: 'Copywriter',
	};

	const plan = plan_factory_change(factory, proposal);

	expect(plan.teams).toEqual([
		{ id: 't1', name: 'Team', purpose: '' },
	]);
	expect(
		plan.members.map((item) => [item.agent_id, item.name]),
	).toEqual([
		['a-Lead', 'Lead'],
		['a-Writer', 'Copywriter'],
		['a-Analyst', 'Reviewer'],
	]);
	expect(plan.removed).toEqual([]);
	expect(plan.turn_limit).toBe(12);
});

test('a member a proposal leaves out is removed, and a new team is added', () => {
	const content = factory_content(factory);

	const proposal: FactoryStarterContent = {
		...content,
		teams: [
			{ name: 'Writing', purpose: 'Words.' },
			{ name: 'Data', purpose: 'Numbers.' },
		],
		members: [
			content.members[0]!,
			{
				...content_member(content, 'Writer'),
				role: 'team_lead',
				team: 'Writing',
			},
			{
				...content_member(content, 'Writer'),
				name: 'Editor',
				team: 'Writing',
			},
			{
				...content_member(content, 'Writer'),
				name: 'Data lead',
				role: 'team_lead',
				team: 'Data',
			},
			{
				...content_member(content, 'Writer'),
				name: 'Counter',
				team: 'Data',
			},
		],
	};

	const plan = plan_factory_change(factory, proposal);

	// Writing keeps the factory's team (same place), Data is new.
	expect(plan.teams.map((team) => team.id)).toEqual(['t1', null]);
	expect(
		plan.members.map((item) => [item.name, item.agent_id, item.team]),
	).toEqual([
		['Lead', 'a-Lead', null],
		['Writer', 'a-Writer', 0],
		// Matched by name, then by place among members of the same role.
		['Editor', null, 0],
		['Data lead', null, 1],
		['Counter', 'a-Analyst', 1],
	]);
	expect(plan.removed).toEqual([]);

	const smaller = plan_factory_change(factory, {
		...content,
		members: content.members.filter(
			(item) => item.name !== 'Analyst',
		),
	});

	expect(smaller.removed).toEqual(['a-Analyst']);
	expect(smaller.members).toHaveLength(2);
});

test('an image is kept only when listed and the member has the shell', () => {
	const content = factory_content(factory);

	const proposal: FactoryStarterContent = {
		...content,
		members: content.members.map((item) =>
			item.name === 'Writer'
				? { ...item, sandbox_image: 'python:3.13-slim' }
				: { ...item, sandbox_image: undefined },
		),
	};

	expect(factory_image_problems(proposal, images)).toEqual([
		'Writer has no shell, so it has no sandbox: leave its image out.',
	]);
	expect(
		factory_image_problems(
			{
				...proposal,
				members: [
					{
						...content_member(content, 'Analyst'),
						sandbox_image: 'ubuntu',
					},
				],
			},
			images,
		)[0],
	).toContain('ubuntu is not an image');

	const settled = settle_factory_proposal(
		content,
		proposal,
		offer,
		images,
	);

	// The writer has no shell; the analyst gave none and keeps its own.
	expect(content_member(settled, 'Writer').sandbox_image).toBeNull();
	expect(content_member(settled, 'Analyst').sandbox_image).toBe(
		'python:3.13-slim',
	);
});
