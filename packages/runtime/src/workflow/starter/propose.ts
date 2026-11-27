import {
	arr,
	bool,
	int,
	nullable,
	obj,
	oneOf,
	str,
	type Static,
} from '@earendil-works/pi-schema';
import type { StarterProposal } from '@werkerai/domain';
import {
	preset_proposal_problems,
	starter_proposal_problems,
} from '@werkerai/rules';
import { define_tool } from '../../tool.ts';
import type { StarterChangeRun } from '../types.ts';

const member = obj({
	role: oneOf(['lead', 'member'] as const),
	name: str(),
	instructions: str(),
	responsibilities: str(),
	model_id: str(),
	allowed_tools: arr(str()),
});

const parameters = obj({
	members: arr(member),
	conversation_prompt: nullable(str()),
	turn_limit: nullable(int()),
	listen: bool(),
	summary: str(),
});

/** The proposal as the tool's arguments give it. */
export function proposal_of(
	args: Static<typeof parameters>,
): StarterProposal {
	return {
		content: {
			members: args.members.map((written) => ({
				role: written.role,
				name: written.name,
				instructions: written.instructions,
				responsibilities: written.responsibilities,
				model_id: written.model_id,
				allowed_tools: [...written.allowed_tools],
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
			'Propose the starter as it should be after the request: every member (role, name, instructions, responsibilities, model_id, allowed_tools) and the room settings, with what the request does not ask about kept exactly as it is, and a summary of one or two sentences. The person applies or discards it.',
		parameters,
		// The model's own tool: a script cannot propose a change.
		callers: ['model'],
		// The proposal is saved once; saving it again changes nothing.
		replay: 'safe',
		execute: async (args) => {
			if (!starter)
				throw new Error('This run does not change a starter.');

			const context = await starter.context();
			const proposal = proposal_of(args);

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
