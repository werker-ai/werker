import { answer_run, get_run } from '@werkerai/db';
import type { Shaping, ShapingDecision } from '@werkerai/domain';
import {
	answers_text,
	recommended_answers,
	typed_answer_problem,
} from '@werkerai/rules';
import type { Database } from './database.ts';
import { is_id } from './ids.ts';

/** What "just do it now" tells creation, after the answers. */
const start_now =
	'The person chose to start now: every recommended answer is accepted. Do not ask anything more and do not show a brief; choose a sensible default for whatever is left open.';

/**
 * The answers creation is given: the person's, with the recommended
 * answer wherever they gave none. Throws a TypeError when there are
 * not as many answers as questions.
 */
function filled_answers(
	recommended: readonly string[],
	answers: readonly string[],
) {
	if (answers.length > recommended.length)
		throw new TypeError('Answer every question.');

	return recommended.map(
		(answer, index) => answers[index]?.trim() || answer,
	);
}

/**
 * Answers the questions creation asked while it shaped the work, one
 * answer per question in the order asked, and queues the run again.
 * An answer left empty takes the question's recommended answer; a
 * typed answer that does not fit its question is thrown as a TypeError.
 * `start` is "just do it now": the work starts with no further stop.
 * When the run waits at its brief instead, the answers replace the
 * ones that brief was written from, and a new brief follows. False
 * when the run waits for neither.
 */
export async function answer_creation(
	db: Database,
	workspace_id: string,
	run_id: string,
	answers: readonly string[],
	resumes: number,
	decision: 'answered' | 'start' = 'answered',
) {
	if (!is_id(run_id)) return false;

	const run = await get_run(db, workspace_id, run_id);

	if (run?.status !== 'needs_input') return false;

	// At the brief, the questions are the ones it was written from.
	const changing = !run.questions?.length;

	const questions = changing
		? run.shaping?.answered?.questions
		: run.questions;

	if (!questions?.length) return false;

	const problems = questions.flatMap((question, index) => {
		const problem = typed_answer_problem(
			question,
			answers[index] ?? '',
		);

		return problem ? [`${question.label}: ${problem}`] : [];
	});

	if (problems.length) throw new TypeError(problems.join(' '));

	const given = filled_answers(
		recommended_answers(questions),
		answers,
	);

	const text = answers_text(questions, given);
	const changed: ShapingDecision = changing ? 'changed' : 'answered';
	const before = run.shaping?.decision;

	// Once the person has said to start, an answer does not take it back.
	const settled =
		before === 'start' || before === 'approved' ? before : undefined;

	const shaping: Shaping = {
		...(settled && run.shaping),
		kind: run.shaping?.kind ?? null,
		rounds: run.shaping?.rounds ?? 1,
		answered: { questions, answers: given },
		decision: settled ?? (decision === 'start' ? 'start' : changed),
	};

	return answer_run(
		db,
		workspace_id,
		run_id,
		decision === 'start'
			? `${text}\n\n${start_now}`
			: `${changing ? 'The person changed their answers:\n' : ''}${text}`,
		resumes,
		shaping,
	);
}

/**
 * Approves the brief a creation stopped with, and queues the run
 * again: the work is saved as the brief says and starts. False when
 * the run is not waiting at a brief.
 */
export async function approve_brief(
	db: Database,
	workspace_id: string,
	run_id: string,
	resumes: number,
) {
	if (!is_id(run_id)) return false;

	const run = await get_run(db, workspace_id, run_id);
	const shaping = run?.shaping;

	if (
		run?.status !== 'needs_input' ||
		run.questions?.length ||
		run.setup?.length ||
		!shaping?.brief
	)
		return false;

	return answer_run(
		db,
		workspace_id,
		run_id,
		'The person approved the brief. Save the work as it says.',
		resumes,
		{ ...shaping, decision: 'approved' },
	);
}

/**
 * "Just do it now" for a creation that waits while it shapes the
 * work: at its questions, every recommended answer is accepted; at
 * its brief, the brief is approved. Either way the work starts with
 * no further stop. False when the run waits for neither.
 */
export async function start_creation(
	db: Database,
	workspace_id: string,
	run_id: string,
	resumes: number,
) {
	if (!is_id(run_id)) return false;

	const run = await get_run(db, workspace_id, run_id);

	if (run?.status !== 'needs_input') return false;

	return run.questions?.length
		? answer_creation(db, workspace_id, run_id, [], resumes, 'start')
		: approve_brief(db, workspace_id, run_id, resumes);
}
