import type { Factory } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	resolve_starter_members,
	starter_content,
	starter_problems,
	starter_purpose,
} from './factory-starters.ts';

const lead = {
	role: 'lead' as const,
	name: 'Editor',
	instructions: 'Coordinate the briefing.',
	responsibilities: 'Plans and reports.',
	model_id: 'big',
	allowed_tools: [],
};

const writer = {
	role: 'member' as const,
	name: 'Writer',
	instructions: 'Write the briefing.',
	responsibilities: 'Drafts.',
	model_id: 'retired',
	allowed_tools: ['shell', 'classify', 'shell'],
};

const factory: Factory = {
	id: 'factory',
	name: 'Briefings',
	description: 'Weekly briefings',
	brief: null,
	conversation_prompt: 'Be brief.',
	turn_limit: 6,
	listen: false,
	starter: null,
	members: [
		{ ...writer, id: 'm2', agent_id: 'a2' },
		{ ...lead, id: 'm1', agent_id: 'a1' },
	],
};

test('a starter saves the members and room settings, lead first, and nothing else', () => {
	expect(starter_content(factory)).toEqual({
		members: [lead, writer],
		conversation_prompt: 'Be brief.',
		turn_limit: 6,
		listen: false,
	});
});

test('a member keeps a model the tenant offers and falls back to the first when it does not', () => {
	const members = resolve_starter_members([lead, writer], {
		models: ['small', 'big'],
		tools: ['shell', 'classify'],
	});

	expect(members.map((member) => member.model_id)).toEqual([
		'big',
		'small',
	]);
	expect(members[1]?.agent).toEqual({
		name: 'Writer',
		instructions: 'Write the briefing.',
	});
	expect(members[1]?.agent_id).toBeUndefined();
});

test('a model picked for the team overrides every member, and no model offered leaves none', () => {
	expect(
		resolve_starter_members([lead, writer], {
			models: ['small', 'big'],
			tools: [],
			model_id: 'small',
		}).map((member) => member.model_id),
	).toEqual(['small', 'small']);
	expect(
		resolve_starter_members([lead, writer], {
			models: [],
			tools: [],
		}).map((member) => member.model_id),
	).toEqual(['', '']);
});

test('a tool the tenant does not have is never granted', () => {
	const [, member] = resolve_starter_members([lead, writer], {
		models: ['big'],
		tools: ['classify', 'web_search'],
	});

	expect(member?.allowed_tools).toEqual(['classify']);
	expect(
		resolve_starter_members([lead, writer], {
			models: ['big'],
			tools: [],
		}).flatMap((resolved) => resolved.allowed_tools),
	).toEqual([]);
});

test('a starter needs one lead, a specialist and complete members', () => {
	expect(starter_problems([lead, writer])).toEqual([]);
	expect(starter_problems([lead])).toHaveLength(1);
	expect(starter_problems([lead, lead])).toHaveLength(1);
	expect(
		starter_problems([lead, { ...writer, instructions: ' ' }]),
	).toEqual([
		'Each member of a starter needs a name, instructions and responsibilities.',
	]);
});

test('a starter saved from a factory says what it is for in one paragraph', () => {
	expect(
		starter_purpose(
			'  Builds a to-do app.\n\nMembers:\n- Lead: plans.',
		),
	).toBe('Builds a to-do app.');
	expect(starter_purpose('')).toBe('');
});
