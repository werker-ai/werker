import type { TeamDraft, TeamSetupContext } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	is_default_team,
	member_tools_offered,
	resolved_team,
	specialises_at_creation,
	team_bounds,
	team_problems,
	team_setup_context,
	team_summary,
} from './factory-team.ts';

const preset_lead = {
	agent_id: 'preset:lead',
	role: 'lead' as const,
	responsibilities: 'Coordinate.',
	model_id: 'big',
};

const preset_member = {
	agent_id: 'preset:member',
	role: 'member' as const,
	responsibilities: 'Do the work.',
	model_id: 'big',
};

const context: TeamSetupContext = {
	factory_name: 'Briefings',
	brief: 'Research competitors and write a weekly briefing.',
	lead: {
		name: 'Factory lead',
		responsibilities: 'Coordinate.',
		instructions: 'Coordinate the work.',
		tools: [],
	},
	specialists: [
		{
			name: 'Unassigned specialist',
			responsibilities: 'Do the work.',
			instructions: 'Carry out the work.',
			tools: ['shell'],
		},
	],
	added_tools: ['shell', 'classify'],
	min_specialists: 1,
	max_specialists: 4,
};

const member = (name: string, tools: string[] = []) => ({
	name,
	responsibilities: `${name} owns its part.`,
	instructions: `You are the ${name}.`,
	tools,
});

const draft = (specialists: TeamDraft['specialists']): TeamDraft => ({
	lead: member('Editor'),
	specialists,
});

test('only the lead preset with one specialist preset is the default team', () => {
	expect(is_default_team([preset_lead, preset_member])).toBe(true);
	expect(
		is_default_team([preset_lead, preset_member, preset_member]),
	).toBe(false);
	expect(
		is_default_team([
			preset_lead,
			{ ...preset_member, agent_id: 'a-saved-agent' },
		]),
	).toBe(false);
	expect(
		is_default_team([
			preset_lead,
			{
				...preset_member,
				agent: { name: 'Writer', instructions: 'Write.' },
			},
		]),
	).toBe(false);
});

test('a team is written at creation only when asked, with a brief, from the default team and no starter', () => {
	const request = {
		specialise: true,
		description: 'Write briefings',
		members: [preset_lead, preset_member],
	};

	expect(specialises_at_creation(request)).toBe(true);
	expect(
		specialises_at_creation({ ...request, specialise: false }),
	).toBe(false);
	expect(
		specialises_at_creation({
			description: request.description,
			members: request.members,
		}),
	).toBe(false);
	expect(
		specialises_at_creation({ ...request, description: '  ' }),
	).toBe(false);
	expect(
		specialises_at_creation({ ...request, starter_id: 'starter' }),
	).toBe(false);
	expect(
		specialises_at_creation({
			...request,
			members: [preset_lead, preset_member, preset_member],
		}),
	).toBe(false);
});

test('a team has one to four specialists, and never fewer than it has', () => {
	expect(team_bounds(0)).toEqual({ min: 1, max: 4 });
	expect(team_bounds(1)).toEqual({ min: 1, max: 4 });
	expect(team_bounds(3)).toEqual({ min: 3, max: 4 });
	expect(team_bounds(6)).toEqual({ min: 6, max: 6 });
});

test('member tools are offered only when the tenant has them', () => {
	expect(member_tools_offered([], false)).toEqual([]);
	expect(member_tools_offered(['classify'], false)).toEqual([
		'classify',
	]);
	expect(
		member_tools_offered(['classify', 'connection_request'], true),
	).toEqual(['classify', 'shell']);
});

test('the context narrows each member to tools the tenant still offers', () => {
	const members = [
		{
			role: 'member' as const,
			name: 'Writer',
			responsibilities: 'Drafts.',
			instructions: 'Write.',
			allowed_tools: ['shell', 'classify'],
		},
		{
			role: 'lead' as const,
			name: 'Editor',
			responsibilities: 'Plans.',
			instructions: 'Lead.',
			allowed_tools: ['classify'],
		},
	];

	const built = team_setup_context({
		factory_name: 'Briefings',
		brief: ' Weekly briefings ',
		members,
		offered: ['shell'],
		preset_tools: null,
	});

	expect(built).toMatchObject({
		brief: 'Weekly briefings',
		lead: { name: 'Editor', tools: [] },
		specialists: [{ name: 'Writer', tools: ['shell'] }],
		added_tools: ['shell'],
		min_specialists: 1,
		max_specialists: 4,
	});

	// A preset that names its tools limits an added specialist to them.
	expect(
		team_setup_context({
			factory_name: 'Briefings',
			brief: 'x',
			members,
			offered: ['shell', 'classify'],
			preset_tools: ['classify', 'not-a-tool'],
		})?.added_tools,
	).toEqual(['classify']);

	// A factory without a lead has nothing to set up.
	expect(
		team_setup_context({
			factory_name: 'Briefings',
			brief: 'x',
			members: members.slice(0, 1),
			offered: [],
			preset_tools: null,
		}),
	).toBeUndefined();
});

test('a team within the bounds, with allowed tools, has no problems', () => {
	expect(
		team_problems(
			draft([
				member('Researcher', ['shell']),
				member('Writer', ['classify', ' Shell ']),
			]),
			context,
		),
	).toEqual([]);
});

test('too few or too many specialists is a problem the generator can fix', () => {
	expect(team_problems(draft([]), context)).toEqual([
		'Give between 1 and 4 specialists; you gave 0.',
	]);
	expect(
		team_problems(
			draft(['A', 'B', 'C', 'D', 'E'].map((name) => member(name))),
			context,
		),
	).toEqual(['Give between 1 and 4 specialists; you gave 5.']);
	expect(
		team_problems(draft([member('A')]), {
			...context,
			min_specialists: 2,
			max_specialists: 2,
		}),
	).toEqual(['Give exactly 2 specialists; you gave 1.']);
});

test('a tool the member or the tenant does not have is refused, never granted', () => {
	// The lead may have no tools, and the first specialist only the shell.
	expect(
		team_problems(
			{
				lead: member('Editor', ['shell']),
				specialists: [
					member('Researcher', ['classify', 'web_browser']),
				],
			},
			context,
		),
	).toEqual([
		'The lead cannot have shell: this member has no tools to choose from, so give none.',
		'Specialist 1 cannot have classify, web_browser: choose only from shell.',
	]);

	// Skipping the check still grants nothing.
	expect(
		resolved_team(
			{
				lead: member('Editor', ['shell']),
				specialists: [
					member('Researcher', ['classify', 'shell', 'shell']),
					member('Writer', ['Classify', 'github_git']),
				],
			},
			context,
		),
	).toMatchObject({
		lead: { tools: [] },
		specialists: [{ tools: ['shell'] }, { tools: ['classify'] }],
	});
});

test('missing text, overlong text and repeated names are problems', () => {
	expect(
		team_problems(
			{
				lead: { ...member('Editor'), instructions: ' ' },
				specialists: [
					{ ...member('editor'), name: ' editor ' },
					{ ...member('Writer'), responsibilities: 'x'.repeat(601) },
				],
			},
			context,
		),
	).toEqual([
		'The lead needs a name, responsibilities and instructions.',
		"Specialist 2's responsibilities is longer than 600 characters.",
		'Give each member a different name.',
	]);
});

test('the saved team is trimmed, with responsibilities on one line', () => {
	const team = resolved_team(
		{
			lead: {
				name: '  Briefing   editor ',
				responsibilities: 'Plans the week.\n  Reports to you. ',
				instructions: '  Line one.\nLine two.  ',
				tools: [],
			},
			specialists: [member('Researcher', ['shell'])],
		},
		context,
	);

	expect(team.lead).toEqual({
		name: 'Briefing editor',
		responsibilities: 'Plans the week. Reports to you.',
		instructions: 'Line one.\nLine two.',
		tools: [],
	});
	expect(team_summary(team)).toBe(
		'- **Briefing editor** (lead): Plans the week. Reports to you.\n- **Researcher**: Researcher owns its part.',
	);
});
