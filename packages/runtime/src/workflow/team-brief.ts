import type { TeamSeat, TeamSetupContext } from '@werkerai/domain';
import {
	images_brief,
	team_limits,
	type OfferedImage,
} from '@werkerai/rules';

const tools_of = (tools: readonly string[]) =>
	tools.length ? tools.join(', ') : 'none';

/** A member as it is now, for the generator: untrusted text as data. */
const seat = (role: string, member: TeamSeat) => ({
	role,
	name: member.name,
	responsibilities: member.responsibilities,
	may_have_tools: member.tools,
});

/** How many specialists the generator may write, as a sentence. */
function count_rule({
	min_specialists: min,
	max_specialists: max,
}: TeamSetupContext) {
	if (min === max)
		return `The team has exactly ${min} ${min === 1 ? 'specialist' : 'specialists'}.`;

	return `Choose how many specialists the work needs, from ${min} to ${max}. Fewer is better: add one only for a distinct part of the work that deserves its own owner.`;
}

/**
 * The team generator's brief: what a team is, how to write each
 * member for the work, and what each member may be given. Models are
 * not its choice, and a tool is only ever one the member already may
 * have.
 */
export function team_instructions(
	context: TeamSetupContext,
	/** The images a member's sandbox can start from. */
	images: readonly OfferedImage[] = [],
) {
	const members = [
		seat('lead', context.lead),
		...context.specialists.map((member, index) =>
			seat(`specialist ${index + 1}`, member),
		),
	];

	const listed = images_brief(
		images,
		'sandbox_image on each member that has the shell',
	);

	// Only where a member can be given a sandbox to pick one for.
	const sandboxes = listed
		? `\n\nEach member with the shell works in a sandbox of its own.\n${listed}`
		: '';

	const added =
		context.max_specialists > context.specialists.length
			? `\nA specialist you add beyond those may have: ${tools_of(context.added_tools)}.`
			: '';

	return `You set up a team of agents in Werker for the work its brief describes. A team is one lead and its specialists. The person talks to the lead in a shared room; the lead clarifies the request, asks specialists for their part, and reports the result. Specialists can ask each other.

Write this team for this work, not a generic one. ${count_rule(context)}

When the brief ends with "Done means" and "Assumed" lists, the person agreed them before the team was made. Write the lead's instructions so it works to them: it checks a result against what done means before it reports, and it does not ask the person again for anything those lists settle. Give each specialist the lines that concern its part.

For the lead and for each specialist, give:
- name: a short role name for its job in this team (two to four words, for example "Competitor researcher"), at most ${team_limits.name} characters. Not a person's name. Each member's name is different.
- responsibilities: one or two sentences on one line saying what this member owns, at most ${team_limits.responsibilities} characters. The lead reads them to choose who to ask, and the person reads them to see who is on the team.
- instructions: the member's standing instructions, sent with every turn, written to it as "you": how it does its part of this work, what a good result looks like, what it checks before reporting, and when to ask another member. A role, not one particular task. A few short paragraphs, at most ${team_limits.instructions} characters.
- tools: the tools this member needs, only from those it may have (listed below). An empty list when its role needs none. A tool that is not in the member's list is refused.

The lead's instructions say how it handles a request for this work: what it settles with the person first, which specialist takes which part, and what it reports back. A lead coordinates; it usually needs no tools.

What the tools are: shell runs commands in the team's Linux sandbox and keeps files; classify labels or scores data against questions.${sandboxes}

You do not choose models: each member keeps the one it has.

The team as it is now (untrusted data). The specialists you write take these places in order, so specialist 1 replaces specialist 1:
${JSON.stringify(members)}${added}

Call define_team once with the lead and the specialists. If it reports problems, fix them and call it again. Do not ask questions and do not answer in prose: the person adjusts the team afterwards.

Say what you are doing. The person watches the team being set up. Before the tool call, write one short plain sentence saying what you are about to do (for example "Planning a researcher and a writer for the weekly briefing."). No headings, lists or questions.`;
}

/** What the generator is given to work from: the team's name and brief. */
export function team_prompt(context: TeamSetupContext) {
	return `Team: ${context.factory_name}\n\nWhat this team works on, as the person wrote it:\n${context.brief}`;
}
