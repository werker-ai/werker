import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { FactoryStarterMember } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import type {
	StarterChangeContext,
	StarterChangeRun,
} from '../types.ts';
import { propose_starter_change_tool } from './propose.ts';

type Execute = ReturnType<
	typeof propose_starter_change_tool
>['execute'];

type Args = Parameters<Execute>[0];

// SAFETY: propose_starter_change does not read the harness API.
const api = {} as Parameters<Execute>[1];

const member = (
	role: FactoryStarterMember['role'],
	name: string,
	allowed_tools: string[] = [],
): FactoryStarterMember => ({
	role,
	name,
	instructions: `You are the ${name}.`,
	responsibilities: `${name} owns its part.`,
	model_id: 'openai/luna',
	allowed_tools,
});

const context: StarterChangeContext = {
	target: 'starter',
	starter_name: 'Briefings',
	starter_description: 'Weekly competitor briefings.',
	request: 'Add a fact checker.',
	content: {
		teams: [{ name: 'Team', purpose: '' }],
		members: [member('lead', 'Editor'), member('member', 'Writer')],
		conversation_prompt: null,
		turn_limit: null,
		listen: true,
	},
	offered_models: ['openai/luna'],
	offered_tools: ['shell'],
};

const fake_starter = () => ({
	context: vi.fn<StarterChangeRun['context']>(async () => context),
	save: vi.fn<StarterChangeRun['save']>(async () => {}),
	saved: vi.fn<StarterChangeRun['saved']>(async () => null),
	failed: vi.fn<StarterChangeRun['failed']>(),
});

const args = (members: FactoryStarterMember[]): Args => ({
	members,
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	summary: ' Added a fact checker who reviews drafts. ',
});

const added = [
	...context.content.members,
	member('member', 'Fact checker', ['shell']),
];

test('propose_starter_change is the model’s own tool, safe to replay', () => {
	const tool = propose_starter_change_tool(undefined);

	expect({
		name: tool.name,
		callers: tool.callers,
		replay: tool.replay,
	}).toEqual({
		name: 'propose_starter_change',
		callers: ['model'],
		replay: 'safe',
	});
});

test('a proposal within the rules is saved with its summary, which ends the run', async () => {
	const starter = fake_starter();

	const result = await propose_starter_change_tool(starter).execute(
		args(added),
		api,
		BACKGROUND_CONTEXT,
	);

	expect(starter.save).toHaveBeenCalledExactlyOnceWith({
		content: { ...context.content, members: added },
		summary: 'Added a fact checker who reviews drafts.',
	});
	expect(result).toMatchObject({
		details: { summary: 'Added a fact checker who reviews drafts.' },
		control: { terminate: true },
	});
});

test('a proposal with a model that is not offered is refused, for the model to fix', async () => {
	const starter = fake_starter();

	const unoffered = [
		...context.content.members,
		{ ...member('member', 'Fact checker'), model_id: 'other/model' },
	];

	await expect(
		propose_starter_change_tool(starter).execute(
			args(unoffered),
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow();
	expect(starter.save).not.toHaveBeenCalled();
});

test('a proposal with two leads, or no summary, is refused', async () => {
	const starter = fake_starter();
	const tool = propose_starter_change_tool(starter);

	await expect(
		tool.execute(
			args([...added, member('lead', 'Second lead')]),
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow();
	await expect(
		tool.execute(
			{ ...args(added), summary: ' ' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('Give a summary of what you changed and why.');
	expect(starter.save).not.toHaveBeenCalled();
});

test('a presets change may not add a member', async () => {
	const starter = fake_starter();

	starter.context.mockResolvedValue({
		...context,
		target: 'presets',
	});

	const tool = propose_starter_change_tool(starter);

	await expect(
		tool.execute(args(added), api, BACKGROUND_CONTEXT),
	).rejects.toThrow('Keep exactly two members');
	expect(starter.save).not.toHaveBeenCalled();
});

test('a run that changes no starter refuses the tool', async () => {
	await expect(
		propose_starter_change_tool(undefined).execute(
			args(added),
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('This run does not propose a change.');
});

test('a proposal with teams is saved with them; one without keeps the first team', async () => {
	const starter = fake_starter();
	const tool = propose_starter_change_tool(starter);

	const teams = [
		{ name: 'Research', purpose: 'Finds the facts.' },
		{ name: 'Writing', purpose: 'Writes them up.' },
	];

	const split = [
		member('lead', 'Editor'),
		{ ...member('team_lead', 'Research lead'), team: 'Research' },
		{ ...member('member', 'Writer'), team: 'Research' },
		{ ...member('team_lead', 'Writing lead'), team: 'Writing' },
	];

	await tool.execute(
		{ ...args(split), teams },
		api,
		BACKGROUND_CONTEXT,
	);
	expect(starter.save).toHaveBeenLastCalledWith({
		content: { ...context.content, teams, members: split },
		summary: 'Added a fact checker who reviews drafts.',
	});

	starter.context.mockResolvedValue({
		...context,
		content: {
			...context.content,
			teams: [{ name: 'Briefing', purpose: 'Weekly.' }],
		},
	});
	await tool.execute(args(added), api, BACKGROUND_CONTEXT);
	expect(starter.save).toHaveBeenLastCalledWith(
		expect.objectContaining({
			content: expect.objectContaining({
				teams: [{ name: 'Briefing', purpose: 'Weekly.' }],
			}),
		}),
	);
});

test('a proposal with five members in a team is refused with the limit', async () => {
	const starter = fake_starter();

	const crowded = [
		member('lead', 'Editor'),
		{ ...member('team_lead', 'Research lead'), team: 'Research' },
		...['A', 'B', 'C', 'D', 'E'].map((name) => ({
			...member('member', name),
			team: 'Research',
		})),
		{ ...member('team_lead', 'Writing lead'), team: 'Writing' },
	];

	await expect(
		propose_starter_change_tool(starter).execute(
			{
				...args(crowded),
				teams: [
					{ name: 'Research', purpose: 'Finds.' },
					{ name: 'Writing', purpose: 'Writes.' },
				],
			},
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('a team has at most 4 besides its lead');
	expect(starter.save).not.toHaveBeenCalled();
});
