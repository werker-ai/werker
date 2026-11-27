import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { TeamSetupContext } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { define_team_tool } from './define-team.ts';
import type { TeamSetup } from './types.ts';

type Execute = ReturnType<typeof define_team_tool>['execute'];

// SAFETY: define_team does not read the harness API.
const api = {} as Parameters<Execute>[1];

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

const fake_team = (images: TeamSetup['images'] = []) => ({
	context: vi.fn<TeamSetup['context']>(async () => context),
	save: vi.fn<TeamSetup['save']>(async () => {}),
	saved: vi.fn<TeamSetup['saved']>(async () => null),
	failed: vi.fn<TeamSetup['failed']>(),
	images,
});

const member = (name: string, tools?: string[]) => ({
	name: ` ${name} `,
	responsibilities: `${name} owns\n its part.`,
	instructions: ` You are the ${name}. `,
	...(tools && { tools }),
});

test('define_team is offered exactly as defined', () => {
	const tool = define_team_tool(undefined);

	expect({
		name: tool.name,
		description: tool.description,
		parameters: JSON.stringify(tool.parameters),
		callers: tool.callers,
		replay: tool.replay,
	}).toMatchInlineSnapshot(`
		{
		  "callers": [
		    "model",
		  ],
		  "description": "Save the team for this work: the lead, then the specialists. Give each a short role name, its responsibilities in one or two sentences, standing instructions for its role, the tools it needs from those it may have, and for a member with the shell the listed image its sandbox starts from, when not the default. Only when the work has separate streams that each need their own owner, give instead 2 to 4 teams, each with a name, a one-line purpose, its lead and at most 4 members, and leave specialists empty; the lead is then the factory lead, who talks to the team leads.",
		  "name": "define_team",
		  "parameters": "{"type":"object","properties":{"lead":{"type":"object","properties":{"name":{"type":"string"},"responsibilities":{"type":"string"},"instructions":{"type":"string"},"tools":{"type":"array","items":{"type":"string"}},"sandbox_image":{"type":"string"}},"required":["name","responsibilities","instructions"],"additionalProperties":false},"specialists":{"type":"array","items":{"type":"object","properties":{"name":{"type":"string"},"responsibilities":{"type":"string"},"instructions":{"type":"string"},"tools":{"type":"array","items":{"type":"string"}},"sandbox_image":{"type":"string"}},"required":["name","responsibilities","instructions"],"additionalProperties":false}},"teams":{"type":"array","items":{"type":"object","properties":{"name":{"type":"string"},"purpose":{"type":"string"},"lead":{"type":"object","properties":{"name":{"type":"string"},"responsibilities":{"type":"string"},"instructions":{"type":"string"},"tools":{"type":"array","items":{"type":"string"}},"sandbox_image":{"type":"string"}},"required":["name","responsibilities","instructions"],"additionalProperties":false},"members":{"type":"array","items":{"type":"object","properties":{"name":{"type":"string"},"responsibilities":{"type":"string"},"instructions":{"type":"string"},"tools":{"type":"array","items":{"type":"string"}},"sandbox_image":{"type":"string"}},"required":["name","responsibilities","instructions"],"additionalProperties":false}}},"required":["name","purpose","lead","members"],"additionalProperties":false}}},"required":["lead","specialists"],"additionalProperties":false}",
		  "replay": "safe",
		}
	`);
});

test('a team within the bounds is trimmed, narrowed and saved, which ends the run', async () => {
	const team = fake_team();

	const result = await define_team_tool(team).execute(
		{
			lead: member('Editor'),
			specialists: [
				member('Researcher', ['Shell']),
				member('Writer', ['classify']),
			],
		},
		api,
		BACKGROUND_CONTEXT,
	);

	expect(team.save).toHaveBeenCalledExactlyOnceWith({
		lead: {
			name: 'Editor',
			responsibilities: 'Editor owns its part.',
			instructions: 'You are the Editor.',
			tools: [],
		},
		specialists: [
			{
				name: 'Researcher',
				responsibilities: 'Researcher owns its part.',
				instructions: 'You are the Researcher.',
				tools: ['shell'],
			},
			{
				name: 'Writer',
				responsibilities: 'Writer owns its part.',
				instructions: 'You are the Writer.',
				tools: ['classify'],
			},
		],
	});
	expect(result).toEqual({
		output: [
			{ type: 'text', text: 'Saved the lead and 2 specialists.' },
		],
		details: {
			team: '- **Editor** (lead): Editor owns its part.\n- **Researcher**: Researcher owns its part.\n- **Writer**: Writer owns its part.',
		},
		control: { terminate: true },
	});
});

test('a team outside the bounds, or with a tool a member may not have, is refused and nothing is saved', async () => {
	const team = fake_team();
	const tool = define_team_tool(team);

	await expect(
		tool.execute(
			{ lead: member('Editor'), specialists: [] },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('Give between 1 and 4 specialists; you gave 0.');

	// The first specialist has the shell only; the lead has no tools.
	await expect(
		tool.execute(
			{
				lead: member('Editor', ['shell']),
				specialists: [member('Researcher', ['classify'])],
			},
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow(
		'The lead cannot have shell: this member has no tools to choose from, so give none. Specialist 1 cannot have classify: choose only from shell.',
	);
	expect(team.save).not.toHaveBeenCalled();
});

test('a run that sets up no team cannot write one', async () => {
	await expect(
		define_team_tool(undefined).execute(
			{ lead: member('Editor'), specialists: [member('Writer')] },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('This run does not set up a team.');
});

const images: TeamSetup['images'] = [
	{ image: 'node:22-alpine', is_default: true, contents: 'node 22' },
	{
		image: 'python:3.13-slim',
		is_default: false,
		contents: 'python',
	},
];

test('a member with the shell keeps the listed image picked for it; one without the shell gets none', async () => {
	const team = fake_team(images);

	await define_team_tool(team).execute(
		{
			lead: {
				...member('Editor'),
				sandbox_image: 'python:3.13-slim',
			},
			specialists: [
				{
					...member('Analyst', ['shell']),
					sandbox_image: 'Python:3.13-slim',
				},
				{
					...member('Writer', ['classify']),
					sandbox_image: 'node:22-alpine',
				},
			],
		},
		api,
		BACKGROUND_CONTEXT,
	);

	const saved = team.save.mock.calls[0]![0];

	expect(saved.lead.sandbox_image).toBeUndefined();
	expect(saved.specialists[0]!.sandbox_image).toBe(
		'python:3.13-slim',
	);
	expect(saved.specialists[1]!.sandbox_image).toBeUndefined();
});

test('a member given an image that is not listed is refused, and nothing is saved', async () => {
	const team = fake_team(images);

	await expect(
		define_team_tool(team).execute(
			{
				lead: member('Editor'),
				specialists: [
					{
						...member('Analyst', ['shell']),
						sandbox_image: 'ubuntu:24.04',
					},
				],
			},
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow(
		'Specialist 1: ubuntu:24.04 is not an image a sandbox can start from.',
	);
	expect(team.save).not.toHaveBeenCalled();
});

const stream = (name: string, members: string[]) => ({
	name,
	purpose: ` ${name} does\n its part. `,
	lead: member(`${name} lead`, ['shell']),
	members: members.map((one) => member(one, ['shell'])),
});

test('teams for separate streams are saved team by team, each member in its place', async () => {
	const team = fake_team(images);

	const result = await define_team_tool(team).execute(
		{
			lead: member('Editor'),
			specialists: [],
			teams: [
				stream('Research', ['Researcher']),
				{
					...stream('Writing', []),
					lead: {
						...member('Writing lead', ['shell']),
						sandbox_image: 'python:3.13-slim',
					},
				},
			],
		},
		api,
		BACKGROUND_CONTEXT,
	);

	const saved = team.save.mock.calls[0]![0];

	expect(saved.specialists).toEqual([]);
	expect(
		saved.teams?.map((item) => [
			item.name,
			item.purpose,
			item.lead.name,
			item.lead.sandbox_image ?? null,
			item.members.map((one) => one.name),
		]),
	).toEqual([
		[
			'Research',
			'Research does its part.',
			'Research lead',
			null,
			['Researcher'],
		],
		[
			'Writing',
			'Writing does its part.',
			'Writing lead',
			'python:3.13-slim',
			[],
		],
	]);
	expect(result.output).toEqual([
		{
			type: 'text',
			text: 'Saved the factory lead and 2 teams of 3 members in all.',
		},
	]);
});

test('five teams are refused with the limit, and nothing is saved', async () => {
	const team = fake_team();

	await expect(
		define_team_tool(team).execute(
			{
				lead: member('Editor'),
				specialists: [],
				teams: ['A', 'B', 'C', 'D', 'E'].map((name) =>
					stream(`Team ${name}`, []),
				),
			},
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('A factory has at most 4 teams; this has 5.');
	expect(team.save).not.toHaveBeenCalled();
});
