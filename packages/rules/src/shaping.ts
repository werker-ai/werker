import type {
	CreationBrief,
	CreationOutcome,
	CreationQuestion,
	Shaping,
	WorkBrief,
} from '@werkerai/domain';

/** The most rounds of questions shaping may ask. */
export const most_rounds = 2;

/** The most lines a brief may have in one list. */
export const most_brief_lines = 8;

const most_parts = 12;
const name_length = 80;
const line_length = 300;
const summary_length = 600;

/** What is wrong with one list of a brief. */
function lines_problems(
	name: string,
	lines: readonly string[],
	most: number,
) {
	const problems: string[] = [];

	if (lines.length > most)
		problems.push(`Keep ${name} to at most ${most} lines.`);

	if (lines.some((line) => !line.trim()))
		problems.push(`A line in ${name} is empty.`);

	if (lines.some((line) => line.length > line_length))
		problems.push(
			`Keep each line in ${name} under ${line_length} characters.`,
		);

	return problems;
}

/**
 * What is wrong with what done means and what was assumed, as
 * sentences the generator can act on; empty when they can be kept.
 */
export function work_brief_problems({ done, assumed }: WorkBrief) {
	const problems: string[] = [];

	if (!done.length)
		problems.push(
			'Say what done means: at least one line in done that can be checked.',
		);

	return [
		...problems,
		...lines_problems('done', done, most_brief_lines),
		...lines_problems('assumed', assumed, most_brief_lines),
	];
}

/**
 * What is wrong with a brief, as sentences the generator can act on;
 * empty when it can be shown.
 */
export function brief_problems(brief: CreationBrief) {
	const problems: string[] = [];

	if (!brief.name.trim()) problems.push('The brief needs a name.');

	if (brief.name.length > name_length)
		problems.push(`Keep the name under ${name_length} characters.`);

	if (!brief.summary.trim())
		problems.push('The brief needs a summary of what will be made.');

	if (brief.summary.length > summary_length)
		problems.push(
			`Keep the summary under ${summary_length} characters.`,
		);

	if (!brief.parts.length)
		problems.push(
			'List in parts the steps, or the team\u2019s members or teams, in plain words.',
		);

	return [
		...problems,
		...lines_problems('parts', brief.parts, most_parts),
		...work_brief_problems(brief),
	];
}

const listed = (lines: readonly string[]) =>
	lines.map((line) => `- ${line}`).join('\n');

/**
 * What done means and what was assumed, as the text the agents that
 * do the work are given. Empty when the brief says nothing.
 */
export function work_brief_text(brief: WorkBrief | null | undefined) {
	if (!brief) return '';

	return [
		brief.done.length ? `Done means:\n${listed(brief.done)}` : '',
		brief.assumed.length ? `Assumed:\n${listed(brief.assumed)}` : '',
	]
		.filter(Boolean)
		.join('\n\n');
}

/** A brief as the text a waiting run shows, and the generator reads. */
export function brief_text(brief: CreationBrief) {
	return [
		`Brief for the ${brief.kind} "${brief.name}": ${brief.summary}`,
		`It has:\n${listed(brief.parts)}`,
		work_brief_text(brief),
	]
		.filter(Boolean)
		.join('\n\n');
}

/** What done means and what was assumed, without the rest of a brief. */
export function work_brief(brief: WorkBrief): WorkBrief {
	const tidy = (lines: readonly string[]) =>
		lines.flatMap((line) => (line.trim() ? [line.trim()] : []));

	return { done: tidy(brief.done), assumed: tidy(brief.assumed) };
}

/** The person has said to start: approved the brief, or just do it now. */
const settled = (shaping: Shaping | undefined) =>
	shaping?.decision === 'approved' || shaping?.decision === 'start';

/**
 * Shaping as it stands when creation stops again: a round of
 * questions counts one more round; a brief keeps the answers it was
 * written from, so they can be changed; any other stop (something not
 * set up) keeps everything, the person's decision too. Once the
 * person has said to start, a later stop never takes that back.
 */
export function next_shaping(
	previous: Shaping | undefined,
	stopped: {
		kind?: CreationOutcome | null | undefined;
		questions?: readonly CreationQuestion[] | undefined;
		brief?: CreationBrief | undefined;
	},
): Shaping {
	const kind =
		stopped.brief?.kind ?? stopped.kind ?? previous?.kind ?? null;

	const rounds = previous?.rounds ?? 0;

	if (stopped.questions) {
		return settled(previous)
			? { ...previous, kind, rounds: rounds + 1 }
			: { kind, rounds: rounds + 1 };
	}

	if (stopped.brief) {
		return previous?.answered
			? {
					kind,
					rounds,
					answered: previous.answered,
					brief: stopped.brief,
				}
			: { kind, rounds, brief: stopped.brief };
	}

	return { ...previous, kind, rounds };
}

/**
 * How creation plans a described run. `shape`: with the person,
 * through questions and a brief they approve. `start`: at once, from
 * the description, the answers so far and sensible defaults; either
 * the run was queued without shaping, or the person approved the brief
 * or chose to start now.
 */
export function shaping_mode(
	shape: boolean,
	shaping: Shaping | undefined,
): 'shape' | 'start' {
	return shape && !settled(shaping) ? 'shape' : 'start';
}

/** Whether creation may still ask a round of questions. */
export function may_ask(shaping: Shaping | undefined) {
	return (shaping?.rounds ?? 0) < most_rounds;
}
