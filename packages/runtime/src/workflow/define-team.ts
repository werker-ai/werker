import {
	arr,
	obj,
	opt,
	str,
	type Static,
} from '@earendil-works/pi-schema';
import type { TeamDraft, TeamMemberDraft } from '@werkerai/domain';
import {
	draft_places,
	drafts_teams,
	map_draft,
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
 * The image each member named, in its place (the lead first), with a
 * sentence to fix for one that is not listed.
 */
function picked_images(
	members: readonly { written: Member; who: string }[],
	images: TeamSetup['images'],
) {
	const picks = members.map(({ written }) =>
		picked_image(written.sandbox_image, images),
	);

	return {
		images: picks.map((pick) => pick.image),
		problems: picks.flatMap((pick, index) =>
			pick.problem ? [`${members[index]!.who}: ${pick.problem}`] : [],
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
	return map_draft(team, (written, place) => {
		const image = images[place];

		return image && written.tools.includes('shell')
			? { ...written, sandbox_image: image }
			: written;
	});
}

const team = obj({
	name: str(),
	// One line: what the team is for.
	purpose: str(),
	lead: member,
	members: arr(member),
});

const parameters = obj({
	lead: member,
	specialists: arr(member),
	// Two to four teams instead of specialists, for separate streams.
	teams: opt(arr(team)),
});

type Args = Static<typeof parameters>;

const drafted = (written: Member): TeamMemberDraft => ({
	name: written.name,
	responsibilities: written.responsibilities,
	instructions: written.instructions,
	tools: written.tools ?? [],
});

/** The draft the arguments give, and each written member with its label. */
function draft_of(args: Args) {
	const teams = args.teams ?? [];

	const draft: TeamDraft = {
		lead: drafted(args.lead),
		specialists: args.specialists.map(drafted),
		...(teams.length && {
			teams: teams.map((item) => ({
				name: item.name,
				purpose: item.purpose,
				lead: drafted(item.lead),
				members: item.members.map(drafted),
			})),
		}),
	};

	const written = teams.length
		? teams.flatMap((item) => [
				{ written: item.lead, who: `The lead of ${item.name}` },
				...item.members.map((one, index) => ({
					written: one,
					who: `Member ${index + 1} of ${item.name}`,
				})),
			])
		: args.specialists.map((one, index) => ({
				written: one,
				who: `Specialist ${index + 1}`,
			}));

	return {
		draft,
		members: [{ written: args.lead, who: 'The lead' }, ...written],
	};
}

/** What the generator is told was saved. */
function saved_text(team: TeamDraft) {
	if (!drafts_teams(team))
		return `Saved the lead and ${team.specialists.length} specialists.`;

	return `Saved the factory lead and ${team.teams?.length ?? 0} teams of ${draft_places(team).length} members in all.`;
}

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
			'Save the team for this work: the lead, then the specialists. Give each a short role name, its responsibilities in one or two sentences, standing instructions for its role, the tools it needs from those it may have, and for a member with the shell the listed image its sandbox starts from, when not the default. Only when the work has separate streams that each need their own owner, give instead 2 to 4 teams, each with a name, a one-line purpose, its lead and at most 4 members, and leave specialists empty; the lead is then the factory lead, who talks to the team leads.',
		parameters,
		// The model's own tool: a script cannot write a team.
		callers: ['model'],
		// The team is written once; saving it again changes nothing.
		replay: 'safe',
		execute: async (args) => {
			if (!team) throw new Error('This run does not set up a team.');

			const context = await team.context();

			const { draft, members } = draft_of(args);

			// An image that is not listed is refused, never started.
			const picks = picked_images(members, team.images);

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
						text: saved_text(written),
					},
				],
				details: { team: team_summary(written) },
				control: { terminate: true },
			};
		},
	});
}
