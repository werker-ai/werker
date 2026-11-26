import {
	arr,
	obj,
	opt,
	str,
	type Static,
} from '@earendil-works/pi-schema';
import type { TeamDraft, TeamMemberDraft } from '@werkerai/domain';
import {
	picked_image,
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
	// One of the images the brief lists; left out for the default.
	sandbox_image: opt(str()),
});

type Member = Static<typeof member>;

/**
 * The image each member named, the lead first, with a sentence to
 * fix for one that is not listed.
 */
function picked_images(
	members: readonly Member[],
	images: TeamSetup['images'],
) {
	const picks = members.map((written) =>
		picked_image(written.sandbox_image, images),
	);

	return {
		images: picks.map((pick) => pick.image),
		problems: picks.flatMap((pick, index) =>
			pick.problem
				? [
						`${index ? `Specialist ${index}` : 'The lead'}: ${pick.problem}`,
					]
				: [],
		),
	};
}

/**
 * The team with each member's image. Only a member that has the
 * shell has a sandbox to start from one; a member without a pick is
 * left as it is, and gets the default.
 */
function with_images(
	team: TeamDraft,
	images: readonly (string | null)[],
): TeamDraft {
	const placed = (written: TeamMemberDraft, index: number) => {
		const image = images[index];

		return image && written.tools.includes('shell')
			? { ...written, sandbox_image: image }
			: written;
	};

	return {
		lead: placed(team.lead, 0),
		specialists: team.specialists.map((written, index) =>
			placed(written, index + 1),
		),
	};
}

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
			'Save the team for this work: the lead, then the specialists. Give each a short role name, its responsibilities in one or two sentences, standing instructions for its role, the tools it needs from those it may have, and for a member with the shell the listed image its sandbox starts from, when not the default.',
		parameters,
		// The model's own tool: a script cannot write a team.
		callers: ['model'],
		// The team is written once; saving it again changes nothing.
		replay: 'safe',
		execute: async (args) => {
			if (!team) throw new Error('This run does not set up a team.');

			const context = await team.context();

			const drafted = (written: Member): TeamMemberDraft => ({
				name: written.name,
				responsibilities: written.responsibilities,
				instructions: written.instructions,
				tools: written.tools ?? [],
			});

			const draft: TeamDraft = {
				lead: drafted(args.lead),
				specialists: args.specialists.map(drafted),
			};

			// An image that is not listed is refused, never started.
			const picks = picked_images(
				[args.lead, ...args.specialists],
				team.images,
			);

			// Sentences the generator can fix before calling again.
			const problems = [
				...team_problems(draft, context),
				...picks.problems,
			];

			if (problems.length) throw new Error(problems.join(' '));

			const written = with_images(
				resolved_team(draft, context),
				picks.images,
			);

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
