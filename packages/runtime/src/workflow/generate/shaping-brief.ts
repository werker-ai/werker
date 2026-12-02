import type { Shaping } from '@werkerai/domain';
import {
	brief_text,
	may_ask,
	most_questions,
	most_rounds,
	type LookupSource,
} from '@werkerai/rules';
import { most_lookups } from './look-up.ts';
import type { Shaped } from '../types.ts';

/** What one planning conversation is told about shaping. */
export type ShapingFacts = {
	shaped: Shaped;
	/** This run can make a team. */
	teams: boolean;
	/** The connected services something can be looked up through. */
	sources: readonly LookupSource[];
};

/** How a question is asked, wherever asking is allowed. */
const question_rules = `Ask only what changes what you build and only the person can say: a preference, a direction, or a fact only they have (which repository, which audience, how far to go). Never ask for something you can look up, something a connected service tells you, or something a sensible default settles: decide those yourself and state them as assumed. Never ask for something the description or an earlier answer already gives. Ask in one call to request_details, with kind set to what you expect to make and two to ${most_questions} questions, never more. Each has a label (a few words), a question (one sentence) and recommended: the answer you would choose, written in a few words as the person would pick it. Give other realistic answers in options where they exist. Leave recommended out only for a fact nobody but the person can know (then give an example). The person can accept every recommendation with one press, so the recommended answers together must make a complete, sensible plan. Never ask in prose: a question written as an answer ends creation as failed.`;

/** What is not a question, in either way of planning. */
const setup_rule = `Never use request_details for something to be connected or set up (a service that is not connected, a sandbox, access to a site): that is not a question for the person. The work is defined as it should be, with what it depends on listed in needs; Werker checks the needs itself and shows the person what to set up.`;

/** How many rounds are left, as the brief says it. */
function rounds_rule(shaping: Shaping | undefined) {
	const asked = shaping?.rounds ?? 0;

	if (!asked)
		return `You may ask one round of questions now. A second round is allowed later only if an answer opens something genuinely new; never more than ${most_rounds} rounds.`;

	return may_ask(shaping)
		? 'The person has already answered one round of questions. Ask a second, last round only if their answers opened something genuinely new that changes what you build; otherwise go straight to the brief.'
		: 'The person has answered every round of questions allowed. Do not ask again: decide whatever is still open and list it as assumed.';
}

/** The part of the brief about looking something up; empty with no source. */
export function lookup_instructions(
	sources: readonly LookupSource[],
) {
	if (!sources.length) return '';

	return `

Looking something up. You have the look_up tool. Do not look anything up by default. Use it only when the description names something whose current facts would change your questions or the plan and you are not sure of them (for example the current major version of a framework it names, or what an API it names offers). At most ${most_lookups} lookups; one is usually enough. Say what you are looking up in about, in a few words. It only reads. Where you can look, by connection id:
${sources.map((source) => `- ${source.id}: ${source.name} (${source.adapter}). ${source.how}`).join('\n')}`;
}

/** Planning with the person: questions, then a brief; nothing is saved. */
function shape_instructions({ shaped, teams }: ShapingFacts) {
	const asks = may_ask(shaped.shaping);

	const kinds = teams
		? 'an agent, a workflow or a team (kind "factory")'
		: 'an agent or a workflow';

	const questions = asks
		? `Questions. ${rounds_rule(shaped.shaping)} ${question_rules}`
		: `Questions. ${rounds_rule(shaped.shaping)}`;

	return `Shape the work with the person before anything is saved. In this conversation you cannot save: it ends when you call ${asks ? 'request_details or ' : ''}propose_brief, and the person then answers. This is the same for ${kinds}.

Understand. Read the description and any earlier answers. Decide what you would make and what is still open. Vague work sent off unshaped produces idle or wrong results, so settle direction now; but do not interview: most descriptions need few questions or none.

${questions}

${setup_rule}

Brief. When the description, with any answers, is complete enough, do not ask: call propose_brief once. After a round of answers, go to the brief unless a second round is truly needed. In the brief: kind; name (a short name for what is saved); summary (what it does, in a sentence or two); parts (each step of a workflow, the one job of an agent, or each member of a team, one plain line each, no tool names; a team can hold several teams, each with its own lead, so when the person names teams, such as a frontend team and a backend team, write one line for each of those teams instead of folding them into one team's members); done (what "done" means: three to six short lines a person could check against the result); assumed (every default you chose without asking, one line each; empty when there are none). Write it for the person, in plain words. They approve it or change their answers; once approved you are given it again to save. If propose_brief reports problems, fix them and call it again.`;
}

/** What the person decided, as the start of planning at once. */
function start_reason({ shaping }: Shaped) {
	if (shaping?.decision === 'approved' && shaping.brief)
		return `The person approved this brief. Save the work exactly as it says: the same kind and name, its parts as the steps or members. What done means and what was assumed are kept from the brief, so you can leave done and assumed out.\n\n${brief_text(shaping.brief)}`;

	if (shaping?.decision === 'start')
		return 'The person chose to start now, without more questions and without a brief to approve. Accept every recommended answer, choose a sensible default for anything still open, and save the work.';

	return 'Plan from the description at once: nobody is following creation to shape it with you.';
}

/** Planning at once: save the work, asking only when it is impossible not to. */
function start_instructions({ shaped, teams }: ShapingFacts) {
	const approved =
		shaped.shaping?.decision === 'approved' && !!shaped.shaping.brief;

	const asks = may_ask(shaped.shaping)
		? `When the work cannot be done at all without a fact only the person has (for example which sites to check, which file or repository, the figures to compare against), do not guess it, do not save and do not make a step whose task is to ask for it: call request_details once instead. That is the only reason to ask now. ${question_rules} Creation then stops, the person answers, and you are given the description again with their answers.`
		: 'Do not ask the person anything more: request_details is not available. When a fact only they have is still missing, write the step so it stops for input with what it needs.';

	const brief = approved
		? ''
		: ' Also give done (what "done" means: three to six short lines a person could check against the result) and assumed (every default you chose without asking, one line each).';

	const team = teams
		? ` For a team, call define_factory once instead, never define_workflow: a short name for the team and, in description, what the team works on, keeping every detail the person gave in the description and in their answers, and any teams they named as teams.${brief ? ' Give done and assumed there too.' : ''} Werker creates the team and writes its members from that description.`
		: '';

	return `Start the work. ${start_reason(shaped)}

The work you save must be complete: every step able to run with nobody to ask. Use what the description, the person's answers, the connected services and sensible defaults give you, and put what the person answered into the steps' instructions. ${asks}

${setup_rule} When something is not set up, creation saves nothing, shows the person what to set up with a way to do it, and you plan again afterwards.

Call define_workflow once with kind, a name for the saved agent or workflow, the agents and the steps.${brief} Give each agent a short name and instructions for its role, not a particular task. Give each step a short name, the name of the agent that does it, and self-contained instructions that say what to produce, using only what step agents can do. Define only agents that a step uses. If define_workflow reports problems, fix them and call it again.${team}`;
}

/**
 * The part of the generator's brief that depends on where shaping
 * stands: shaping the work with the person, or saving it at once.
 */
export function shaping_instructions(facts: ShapingFacts) {
	return facts.shaped.mode === 'shape'
		? shape_instructions(facts)
		: start_instructions(facts);
}
