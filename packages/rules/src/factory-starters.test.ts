import type { Factory } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	resolve_starter_members,
	starter_content,
	starter_problems,
	starter_purpose,
	starter_teams,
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
	teams: [{ id: 't1', name: 'Team', purpose: '', position: 0 }],
	members: [
		{ ...writer, id: 'm2', agent_id: 'a2', team_id: 't1' },
		{ ...lead, id: 'm1', agent_id: 'a1', team_id: null },
	],
};

test('a starter saves the members and room settings, lead first, and nothing else', () => {
	expect(starter_content(factory)).toEqual({
		teams: [{ name: 'Team', purpose: '' }],
		members: [lead, { ...writer, team: 'Team' }],
		conversation_prompt: 'Be brief.',
		turn_limit: 6,
		listen: false,
	});
});

test('a member keeps a model the workspace offers and falls back to the first when it does not', () => {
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

test('a tool the workspace does not have is never granted', () => {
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

test('a starter saved before teams reads as one team, and a one-team factory round-trips', () => {
	expect(starter_teams({})).toEqual([{ name: 'Team', purpose: '' }]);
	expect(starter_problems([lead, writer], [])).toEqual([]);

	const content = starter_content(factory);

	const [, member] = resolve_starter_members(
		content.members,
		{ models: ['big'], tools: [] },
		content.teams,
	);

	expect(content.teams).toEqual([{ name: 'Team', purpose: '' }]);
	expect(member?.team).toBe(0);
	expect(
		resolve_starter_members([lead, writer], {
			models: [],
			tools: [],
		})[1]?.team,
	).toBe(0);
});

test('a starter of three teams gives each member its team index', () => {
	const teams = ['API', 'Data', 'Docs'].map((name) => ({
		name,
		purpose: '',
	}));

	const members = [
		lead,
		...teams.flatMap((team) => [
			{
				...writer,
				role: 'team_lead' as const,
				name: `${team.name} Lead`,
				team: team.name,
			},
			{
				...writer,
				name: `${team.name} Writer`,
				team: team.name.toLowerCase(),
			},
		]),
	];

	expect(starter_problems(members, teams)).toEqual([]);
	expect(
		resolve_starter_members(
			members,
			{ models: ['big'], tools: [] },
			teams,
		).map((member) => member.team),
	).toEqual([0, 0, 0, 1, 1, 2, 2]);
});

test('a starter is held to the team limits with their sentences', () => {
	expect(
		starter_problems(
			[lead, { ...writer, team: 'Ghost' }],
			[{ name: 'Team', purpose: '' }],
		),
	).toEqual([
		'Writer is in a team the factory does not have: Ghost.',
	]);
});
