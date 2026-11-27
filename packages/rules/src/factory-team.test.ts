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

const team = (
	name: string,
	lead: string,
	members: string[],
): NonNullable<TeamDraft['teams']>[number] => ({
	name,
	purpose: `${name} does its part.`,
	lead: member(lead, ['shell']),
	members: members.map((item) => member(item, ['shell'])),
});

const teamed = (
	teams: NonNullable<TeamDraft['teams']>,
): TeamDraft => ({
	lead: member('Editor'),
	specialists: [],
	teams,
});

const shell_context: TeamSetupContext = {
	...context,
	added_tools: ['shell'],
};

test('a draft of two teams within the limits has no problems', () => {
	expect(
		team_problems(
			teamed([
				team('Research', 'Research lead', ['Researcher']),
				team('Writing', 'Writing lead', ['Writer', 'Checker']),
			]),
			shell_context,
		),
	).toEqual([]);
});

test('five teams, or five members in a team, are refused with the limits', () => {
	const five = ['A', 'B', 'C', 'D', 'E'].map((name) =>
		team(`Team ${name}`, `${name} lead`, [`${name} member`]),
	);

	expect(team_problems(teamed(five), shell_context)).toContain(
		'A factory has at most 4 teams; this has 5. Merge or remove one.',
	);
	expect(
		team_problems(
			teamed([
				team('Research', 'Research lead', [
					'R1',
					'R2',
					'R3',
					'R4',
					'R5',
				]),
				team('Writing', 'Writing lead', ['Writer']),
			]),
			shell_context,
		),
	).toContain(
		'Research has 5 members; a team has at most 4 besides its lead. Move one to another team or remove it.',
	);
});

test('one team given as teams, or a team without a purpose, is a problem', () => {
	expect(
		team_problems(
			teamed([team('Research', 'Research lead', ['Researcher'])]),
			shell_context,
		),
	).toContain(
		'Give 2 to 4 teams, or for one team leave teams out and give specialists.',
	);
	expect(
		team_problems(
			teamed([
				{ ...team('Research', 'Research lead', []), purpose: ' ' },
				team('Writing', 'Writing lead', []),
			]),
			shell_context,
		),
	).toEqual(['Give the team "Research" a purpose of one line.']);
});

test('a draft with teams keeps every member the factory has', () => {
	expect(
		team_problems(
			teamed([
				team('Research', 'Research lead', []),
				team('Writing', 'Writing lead', []),
			]),
			{ ...shell_context, min_specialists: 3 },
		),
	).toEqual([
		'Give at least 3 members besides the factory lead in all, as no member is removed; you gave 2.',
	]);
});

test('a one-team draft is unchanged by teams', () => {
	const one = draft([member('Researcher', ['shell'])]);

	expect(team_problems(one, context)).toEqual([]);
	expect(resolved_team(one, context)).toEqual({
		lead: member('Editor'),
		specialists: [member('Researcher', ['shell'])],
	});
});

test('a factory with teams now is told when one team cannot hold its members', () => {
	expect(
		team_problems(
			draft(['A', 'B', 'C', 'D', 'E'].map((name) => member(name))),
			{
				...context,
				teams: [
					{ name: 'Research', purpose: '' },
					{ name: 'Writing', purpose: '' },
				],
				min_specialists: 5,
				max_specialists: 5,
			},
		),
	).toEqual([
		'This factory has 5 members besides its lead, more than one team holds (4): keep them in 2 to 4 teams.',
	]);
});

test('the context of a factory with teams has them, and each seat its role and team', () => {
	const built = team_setup_context({
		factory_name: 'Briefings',
		brief: 'x',
		teams: [
			{ id: 't1', name: 'Research', purpose: 'Finds.' },
			{ id: 't2', name: 'Writing', purpose: 'Writes.' },
		],
		members: [
			{
				...context.lead,
				role: 'lead',
				allowed_tools: [],
				team_id: null,
			},
			{
				...member('R'),
				role: 'team_lead',
				allowed_tools: [],
				team_id: 't1',
			},
			{
				...member('W'),
				role: 'member',
				allowed_tools: [],
				team_id: 't2',
			},
		],
		offered: [],
		preset_tools: null,
	});

	expect(built?.teams).toEqual([
		{ name: 'Research', purpose: 'Finds.' },
		{ name: 'Writing', purpose: 'Writes.' },
	]);
	expect(
		built?.specialists.map(({ name, role, team: of }) => [
			name,
			role,
			of,
		]),
	).toEqual([
		['R', 'team_lead', 'Research'],
		['W', 'member', 'Writing'],
	]);
	expect(built?.min_specialists).toBe(2);
});

test('a saved draft with teams is trimmed and summed up team by team', () => {
	const saved = resolved_team(
		teamed([
			{
				...team('  Research ', 'Research lead', []),
				purpose: ' Finds\n facts. ',
			},
			team('Writing', 'Writing lead', ['Writer']),
		]),
		shell_context,
	);

	expect(saved.teams?.[0]).toMatchObject({
		name: 'Research',
		purpose: 'Finds facts.',
	});
	expect(team_summary(saved)).toBe(
		[
			'- **Editor** (factory lead): Editor owns its part.',
			'- **Research**: Finds facts.',
			'  - **Research lead** (team lead): Research lead owns its part.',
			'- **Writing**: Writing does its part.',
			'  - **Writing lead** (team lead): Writing lead owns its part.',
			'  - **Writer**: Writer owns its part.',
		].join('\n'),
	);
});
