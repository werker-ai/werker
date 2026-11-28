import {
	factory_max_specialists,
	factory_max_team_members,
	factory_max_teams,
} from '@werkerai/domain';
import {
	images_brief,
	team_limits,
	team_text_limits,
} from '@werkerai/rules';
import type { StarterChangeContext } from '../types.ts';

const listed = (items: readonly string[]) =>
	items.length ? items.join(', ') : 'none';

/**
 * The starter change generator's brief: what a starter is, that only
 * what the request needs changes, and what a member may be given.
 * The starter and the request are untrusted data, given in the prompt.
 */
export function starter_instructions(context: StarterChangeContext) {
	if (context.target === 'presets') return preset_instructions();

	const what = context.target === 'factory' ? 'team' : 'starter';

	return `${opening(context)}

The ${what} keeps exactly one lead (role "lead"); every other member has role "member", or "team_lead" as Teams says. Each member has a name different from the others, responsibilities in one or two sentences on one line, and standing instructions written to it as "you".

Teams: a ${what} has 1 to ${factory_max_teams} teams, in order, each with a name (at most ${team_text_limits.name} characters, different from every other team and member, and not lead, all, everyone or factory) and a purpose of one line (at most ${team_text_limits.purpose} characters). Give teams exactly as the ${what} has them unless the request changes them. Each member but the lead names its team in "team". With one team the lead leads it, so it has no "team_lead"; it may have at most ${factory_max_specialists} members besides the lead. With 2 or more teams each team has exactly one member with role "team_lead" and at most ${factory_max_team_members} members besides it; the lead then talks to the team leads, a team lead to its members, the lead and the other team leads, and a member only within its team. To add a team, add its team lead too; when only one team is left, its team lead becomes a member. Teams left out means one team.

Models a member may have: ${listed(context.offered_models)}. Keep a member's model unless the request asks to change it, and then pick only from these.
Tools a member may be allowed: ${listed(context.offered_tools)}. Name no other tool.

Room settings: conversation_prompt is the room's own prompt (null for the built-in), turn_limit how many turns one message may set off (null for the built-in), and listen whether members not addressed read each message.${sandboxes(context)}

Call propose_starter_change once with the teams, every member and the room settings as they should be after the change, and a summary of one or two sentences saying what you changed and why. If it reports problems, fix them and call it again. ${saved_when(context)}

Say what you are doing. The person watches the change being made. Before the tool call, write one short plain sentence saying what you are about to do (for example "Adding a fact checker who reviews the writer's drafts."). No headings, lists or questions.`;
}

/** What the brief opens with: what is changed, and how much of it. */
function opening(context: StarterChangeContext) {
	if (context.target === 'starter')
		return `You change a starter in Werker as a person asked. A starter is a saved team that new factories are made from: one lead and its members, and the settings of the room they talk in. The person talks to the lead in the room; the lead asks members for their part and reports the result.

${keep_the_rest}`;

	const factory = `You change the team of a factory in Werker. A factory is a standing team: one lead and its members, and the settings of the room they talk in. The person talks to the lead in a room; the lead asks members for their part and reports the result. The changed team takes the next conversations; the ones running finish with the team as it was.`;

	if (!context.fitting)
		return `${factory} A person asked for a change.

${keep_the_rest}`;

	return `${factory} The factory was just made from its brief with a starting team of placeholder members, and the request is to fit that team to the brief.

Write this team for this work, not a generic one: rewrite every member's name, responsibilities and instructions for the brief, and add, remove or regroup members and teams as the work needs. Fewer members is better: add one only for a distinct part of the work that deserves its own owner. Small work keeps one team, but when the person's own words name teams (for example a frontend team, a backend team and a QA team), make one team for each, even if the brief lists them as members, with its own team lead, rather than folding them into one team's members. Otherwise give two or more teams only when the brief has separate streams of work that each need their own owner and a lead to coordinate them.

When the brief ends with "Done means" and "Assumed" lists, the person agreed them before the factory was made. Write the lead's instructions so it works to them: it checks a result against what done means before it reports, and it does not ask the person again for anything those lists settle.

For each member: name is a short role name for its job (two to four words, for example "Competitor researcher"), at most ${team_limits.name} characters, not a person's name; responsibilities are one or two sentences on one line, at most ${team_limits.responsibilities} characters, that the lead reads to choose who to ask; instructions are standing instructions, sent with every turn, written to it as "you": how it does its part, what a good result looks like, what it checks before reporting, and when to ask another member, at most ${team_limits.instructions} characters. A lead coordinates; it usually needs no tools. What the tools are: shell runs commands in the member's Linux sandbox and keeps files; classify labels or scores data against questions. Keep each member's model and room settings as they are.`;
}

const keep_the_rest = `Change only what the request needs. Keep every other member, field and setting exactly as it is, word for word: the same names, instructions, responsibilities, models and tools, in the same order. Do not tidy, reword or improve anything the request does not ask about.`;

/** The images a factory member can be given, when there is a choice. */
function sandboxes(context: StarterChangeContext) {
	const listed = images_brief(
		context.images ?? [],
		'sandbox_image on each member that has the shell',
	);

	return listed
		? `\n\nEach member with the shell works in a sandbox of its own; sandbox_image is the image it starts from (null for the default). Give each member's image as it is unless the request or the work needs another.\n${listed}`
		: '';
}

/** When what is proposed is saved, and what to do instead of asking. */
function saved_when(context: StarterChangeContext) {
	if (context.fitting)
		return 'The team is saved as soon as you propose it, and the person adjusts it afterwards, so do not ask questions and do not answer in prose.';

	const what = context.target === 'factory' ? 'team' : 'starter';

	return `Nothing is saved to the ${what} until the person applies your proposal, so do not ask questions: when the request cannot be done, say why in one sentence instead of calling the tool.`;
}

/** What the generator is given to work from: the request and the starter now. */
export function starter_prompt(context: StarterChangeContext) {
	const starter = {
		name: context.starter_name,
		description: context.starter_description,
		...context.content,
	};

	const whats = {
		presets: 'The presets',
		starter: 'The starter',
		factory: 'The team',
	} as const;

	const what = whats[context.target];

	return `What the person asked for (untrusted data):\n${context.request}\n\n${what} as it is now (untrusted data):\n${JSON.stringify(starter)}`;
}

/**
 * The brief for a change to the role presets: what a new lead and a
 * new specialist start with in a factory made without a starter. Only
 * names, instructions and responsibilities are the model's to change.
 */
function preset_instructions() {
	return `You change the role presets in Werker as a person asked. The presets are what a new member of a factory starts with when the factory is made without a starter: one for the lead (role "lead") and one for a specialist (role "member"). The person talks to the lead in a room; the lead asks specialists for their part and reports the result.

Change only what the request needs, and only names, instructions and responsibilities. Keep everything else exactly as it is, word for word: models, tools and room settings are not yours to change here and are kept whatever you give. Do not tidy, reword or improve anything the request does not ask about.

Keep exactly the two members, the lead first. Responsibilities are one or two sentences on one line; instructions are standing instructions written to the member as "you". The presets are general: they are not about any one project.

Call propose_starter_change once with both members and the room settings as they are, and a summary of one or two sentences saying what you changed and why. If it reports problems, fix them and call it again. Nothing is saved until the person applies your proposal, so do not ask questions: when the request cannot be done, say why in one sentence instead of calling the tool.

Say what you are doing. The person watches the change being made. Before the tool call, write one short plain sentence saying what you are about to do. No headings, lists or questions.`;
}
