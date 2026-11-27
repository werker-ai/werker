import type { FactoryStarterContent } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	most_proposed_turns,
	settle_starter_proposal,
	starter_proposal_problems,
	starter_settings_problems,
} from './proposal.ts';

const lead = {
	role: 'lead' as const,
	name: 'Editor',
	instructions: 'Plan the docs.',
	responsibilities: 'Plans.',
	model_id: 'old/model',
	allowed_tools: [],
};

const writer = {
	role: 'member' as const,
	name: 'Writer',
	instructions: 'Write pages.',
	responsibilities: 'Writes.',
	model_id: 'a/one',
	allowed_tools: ['shell'],
};

const current: FactoryStarterContent = {
	teams: [{ name: 'Team', purpose: '' }],
	members: [lead, writer],
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
};

const offer = { models: ['a/one', 'a/two'], tools: ['shell'] };

test('a proposal within the offer has no problems', () => {
	expect(starter_proposal_problems(current, current, offer)).toEqual(
		[],
	);
	expect(
		starter_proposal_problems(
			current,
			{
				...current,
				turn_limit: 10,
				members: [lead, { ...writer, model_id: 'a/two' }],
			},
			offer,
		),
	).toEqual([]);
});

test('a model kept from the member now is allowed; a new one must be offered', () => {
	expect(
		starter_proposal_problems(
			current,
			{
				...current,
				members: [{ ...lead, model_id: 'b/new' }, writer],
			},
			offer,
		),
	).toEqual([
		'Editor cannot have model b/new: choose from a/one, a/two.',
	]);
});

test('tools come only from the offer, and the team must be whole', () => {
	const problems = starter_proposal_problems(
		current,
		{
			...current,
			turn_limit: most_proposed_turns + 1,
			members: [
				{ ...lead, allowed_tools: ['web'] },
				{ ...writer, name: 'editor' },
			],
		},
		offer,
	);

	expect(problems).toEqual([
		'Give each member a different name.',
		'Editor cannot have web: choose only from shell.',
		`The turn limit must be a whole number from 1 to ${most_proposed_turns}, or null for the built-in.`,
	]);
	expect(
		starter_proposal_problems(
			current,
			{ ...current, members: [lead] },
			offer,
		),
	).toEqual(['A starter needs one lead and at least one member.']);
});

test('too many members besides the lead is refused', () => {
	const many = Array.from({ length: 5 }, (_, index) => ({
		...writer,
		name: `Writer ${index}`,
	}));

	expect(
		starter_proposal_problems(
			current,
			{ ...current, members: [lead, ...many] },
			offer,
		),
	).toEqual(['Give at most 4 members besides the lead.']);
});

test('settling drops tools and falls back to the model the member has', () => {
	const settled = settle_starter_proposal(
		current,
		{
			teams: current.teams,
			conversation_prompt: '  ',
			turn_limit: 500,
			listen: false,
			members: [
				{
					...writer,
					model_id: 'b/new',
					allowed_tools: ['shell', 'web', 'shell'],
				},
				{ ...lead, name: ' Editor ', model_id: 'b/new' },
				{
					...writer,
					name: 'Reviewer',
					model_id: 'c/x',
					allowed_tools: [],
				},
			],
		},
		offer,
	);

	expect(settled).toEqual({
		teams: current.teams,
		conversation_prompt: null,
		turn_limit: most_proposed_turns,
		listen: false,
		members: [
			{ ...lead, model_id: 'old/model' },
			{ ...writer, team: 'Team', allowed_tools: ['shell'] },
			{
				...writer,
				team: 'Team',
				name: 'Reviewer',
				model_id: 'a/one',
				allowed_tools: [],
			},
		],
	});
});

test('room settings are bounded', () => {
	expect(
		starter_settings_problems({
			conversation_prompt: null,
			turn_limit: 0,
		}),
	).toHaveLength(1);
	expect(
		starter_settings_problems({
			conversation_prompt: 'x'.repeat(20_001),
			turn_limit: null,
		}),
	).toEqual([
		'The conversation prompt is longer than 20000 characters.',
	]);
});

const backend = (
	name: string,
	role: 'team_lead' | 'member',
	team: string,
) => ({
	...writer,
	name,
	role,
	team,
});

const split: FactoryStarterContent = {
	...current,
	teams: [
		{ name: ' API ', purpose: ' Serves requests. ' },
		{ name: 'Data', purpose: 'Keeps the data.' },
	],
	members: [
		backend('Schema Designer', 'member', 'data'),
		lead,
		backend('API Lead', 'team_lead', 'API'),
		backend('Data Lead', 'team_lead', 'Data'),
		backend('Endpoint Writer', 'member', 'API'),
	],
};

test('a proposal that splits one team into two has no problems and settles by team', () => {
	expect(starter_proposal_problems(current, split, offer)).toEqual(
		[],
	);

	const settled = settle_starter_proposal(current, split, offer);

	expect(settled.teams).toEqual([
		{ name: 'API', purpose: 'Serves requests.' },
		{ name: 'Data', purpose: 'Keeps the data.' },
	]);
	expect(
		settled.members.map((member) => [
			member.name,
			member.role,
			member.team,
		]),
	).toEqual([
		['Editor', 'lead', undefined],
		['API Lead', 'team_lead', 'API'],
		['Endpoint Writer', 'member', 'API'],
		['Data Lead', 'team_lead', 'Data'],
		['Schema Designer', 'member', 'Data'],
	]);
});

test('a proposal with teams is held to the team limits', () => {
	const problems = starter_proposal_problems(
		current,
		{
			...split,
			members: [
				lead,
				backend('API Lead', 'team_lead', 'API'),
				backend('Other Lead', 'team_lead', 'API'),
				...[1, 2, 3, 4, 5].map((index) =>
					backend(`Writer ${index}`, 'member', 'API'),
				),
			],
		},
		offer,
	);

	expect(problems).toContain('API has 2 leads; a team has one.');
	expect(problems).toContain(
		'Data needs a lead: make one of its members its lead.',
	);
	expect(problems).toContain(
		'API has 5 members; a team has at most 4 besides its lead. Move one to another team or remove it.',
	);
	expect(problems).not.toContain(
		'Give at most 4 members besides the lead.',
	);
});

test('with one team a proposed team lead becomes a member', () => {
	const settled = settle_starter_proposal(
		current,
		{ ...current, members: [lead, { ...writer, role: 'team_lead' }] },
		offer,
	);

	expect(settled.members[1]?.role).toBe('member');
	expect(
		starter_proposal_problems(
			current,
			{
				...current,
				members: [lead, { ...writer, role: 'team_lead' }],
			},
			offer,
		),
	).toEqual([
		'With one team the factory lead leads it, so Writer cannot be a team lead: make it a member or add a second team.',
	]);
});
