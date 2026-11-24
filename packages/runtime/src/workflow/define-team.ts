import { arr, obj, opt, str } from '@earendil-works/pi-schema';
import type { TeamDraft } from '@werkerai/domain';
import {
	resolved_team,
	team_problems,
	team_summary,
} from '@werkerai/rules';
import { define_tool } from '../tool.ts';
import type { TeamSetup } from './types.ts';

const member = obj({
	name: str(),
	responsibilities: str(),
	instructions: str(),
	tools: opt(arr(str())),
});

const parameters = obj({ lead: member, specialists: arr(member) });

/**
 * The team generator's tool: saves the lead and the specialists it
 * wrote for a factory's brief, unless the team is outside the bounds
 * or names a tool a member may not have. `team` is the run's factory;
 * undefined in a run that sets up no team, where the tool refuses.
 */
export function define_team_tool(team: TeamSetup | undefined) {
	return define_tool({
		name: 'define_team',
		description:
			'Save the team for this work: the lead, then the specialists. Give each a short role name, its responsibilities in one or two sentences, standing instructions for its role, and the tools it needs from those it may have.',
		parameters,
		// The model's own tool: a script cannot write a team.
		callers: ['model'],
		// The team is written once; saving it again changes nothing.
		replay: 'safe',
		execute: async (args) => {
			if (!team) throw new Error('This run does not set up a team.');

			const context = await team.context();

			const draft: TeamDraft = {
				lead: { ...args.lead, tools: args.lead.tools ?? [] },
				specialists: args.specialists.map((specialist) => ({
					...specialist,
					tools: specialist.tools ?? [],
				})),
			};

			// Sentences the generator can fix before calling again.
			const problems = team_problems(draft, context);

			if (problems.length) throw new Error(problems.join(' '));

			const written = resolved_team(draft, context);

			await team.save(written);

			return {
				output: [
					{
						type: 'text',
						text: `Saved the lead and ${written.specialists.length} specialists.`,
					},
				],
				details: { team: team_summary(written) },
				control: { terminate: true },
			};
		},
	});
}
