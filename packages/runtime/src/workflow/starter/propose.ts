import {
	arr,
	bool,
	int,
	nullable,
	obj,
	oneOf,
	opt,
	str,
	type Static,
} from '@earendil-works/pi-schema';
import {
	factory_default_team_name,
	type FactoryStarterContent,
	type StarterProposal,
} from '@werkerai/domain';
import {
	factory_image_problems,
	preset_proposal_problems,
	starter_proposal_problems,
} from '@werkerai/rules';
import { define_tool } from '../../tool.ts';
import type { StarterChangeRun } from '../types.ts';

const member = obj({
	role: oneOf(['lead', 'team_lead', 'member'] as const),
	// The name of its team; left out for the lead, or for the first team.
	team: opt(str()),
	name: str(),
	instructions: str(),
	responsibilities: str(),
	model_id: str(),
	allowed_tools: arr(str()),
	// A factory member's sandbox image; null for the default.
	sandbox_image: opt(nullable(str())),
});

const parameters = obj({
	// The teams in order; left out for one team.
	teams: opt(arr(obj({ name: str(), purpose: str() }))),
	members: arr(member),
	conversation_prompt: nullable(str()),
	turn_limit: nullable(int()),
	listen: bool(),
	summary: str(),
});

/**
 * The proposal as the tool's arguments give it. Without teams it keeps
 * one team: the starter's first, as it is named now.
 */
export function proposal_of(
	args: Static<typeof parameters>,
	current?: Pick<FactoryStarterContent, 'teams'>,
): StarterProposal {
	const teams = args.teams?.length
		? args.teams
		: [
				current?.teams[0] ?? {
					name: factory_default_team_name,
					purpose: '',
				},
			];

	return {
		content: {
			teams: teams.map(({ name, purpose }) => ({ name, purpose })),
			members: args.members.map((written) => ({
				role: written.role,
				...(written.team !== undefined && { team: written.team }),
				name: written.name,
				instructions: written.instructions,
				responsibilities: written.responsibilities,
				model_id: written.model_id,
				allowed_tools: [...written.allowed_tools],
				...(written.sandbox_image !== undefined && {
					sandbox_image: written.sandbox_image,
				}),
			})),
			conversation_prompt: args.conversation_prompt,
			turn_limit: args.turn_limit,
			listen: args.listen,
		},
		summary: args.summary.trim(),
	};
}

/**
 * The starter change generator's tool: saves the starter as it would
 * be after the request, unless it breaks a starter's rules or uses a
 * model or tool the request may not. `starter` is the run's request;
 * undefined in a run that changes no starter, where the tool refuses.
 */
export function propose_starter_change_tool(
	starter: StarterChangeRun | undefined,
) {
	return define_tool({
		name: 'propose_starter_change',
		description:
			'Propose the starter or team as it should be after the request: its teams (name, one-line purpose; 1 to 4, left out for one team), every member (role lead, team_lead or member, team by name, name, instructions, responsibilities, model_id, allowed_tools, and for a factory member sandbox_image; with 2 or more teams each team has one team_lead and at most 4 members besides it) and the room settings, with what the request does not ask about kept exactly as it is, and a summary of one or two sentences.',
		parameters,
		// The model's own tool: a script cannot propose a change.
		callers: ['model'],
		// The proposal is saved once; saving it again changes nothing.
		replay: 'safe',
		execute: async (args) => {
			if (!starter)
				throw new Error('This run does not propose a change.');

			const context = await starter.context();
			const proposal = proposal_of(args, context.content);

			// Sentences the generator can fix before calling again.
			const problems = [
				...(context.target === 'presets'
					? preset_proposal_problems(proposal.content)
					: starter_proposal_problems(
							context.content,
							proposal.content,
							{
								models: context.offered_models,
								tools: context.offered_tools,
							},
						)),
				...(context.target === 'factory'
					? factory_image_problems(
							proposal.content,
							context.images ?? [],
						)
					: []),
				...(proposal.summary
					? []
					: ['Give a summary of what you changed and why.']),
			];

			if (problems.length) throw new Error(problems.join(' '));

			await starter.save(proposal);

			return {
				output: [
					{
						type: 'text',
						text: 'Proposed the change. The person applies or discards it.',
					},
				],
				details: { summary: proposal.summary },
				control: { terminate: true },
			};
		},
	});
}
