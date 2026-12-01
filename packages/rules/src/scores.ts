import { score_reasons, type ScoreReason } from '@werkerai/domain';

/** Longest name and question a score definition may have. */
export const score_text_limits = { name: 80, question: 500 } as const;

/** 32-bit FNV-1a of a string: the same everywhere, with no built-ins. */
function fnv1a(text: string) {
	let hash = 0x811c9dc5;

	for (let index = 0; index < text.length; index++) {
		hash ^= text.charCodeAt(index);
		hash = Math.imul(hash, 0x01000193);
	}

	return hash >>> 0;
}

/**
 * Whether a definition's sample takes this run. Decided by the run and
 * the definition alone, so a retried or re-claimed run gets the same
 * answer, and two definitions sample different runs.
 */
export function score_sampled(
	run_id: string,
	definition_id: string,
	sample_percent: number,
) {
	if (!(sample_percent > 0)) return false;

	if (sample_percent >= 100) return true;

	// Hundredths of a percent, so 1% is not rounded away.
	return (
		fnv1a(`${run_id}:${definition_id}`) % 10_000 <
		sample_percent * 100
	);
}

/** A verdict is a pass at or above this probability of yes. */
export const score_pass_probability = 0.5;

/** The judge's reason question, given which way the answer went. */
const reason_question = (question: string, answer: 'yes' | 'no') =>
	({
		type: 'choice',
		instructions: `The answer to this question about the run is ${answer}: ${question.trim()} Which one statement best explains why the answer is ${answer}?`,
		criteria: { ...score_reasons },
	}) as const;

/**
 * What a room turn is, for any question about one. Only context: what
 * counts as doing what was asked is the built-in definition's own
 * question (`builtin_scores`), not a rule for every question.
 */
const room_turn_context =
	'This is one turn of a member in a team room: `turn` is the message it answered, what it was told to do and the replies of the members it asked. A member may be told the message is not for it and to stay quiet, or asked to coordinate by handing work to other members. ';

/**
 * classify@1's questions for one score: whether the answer to the
 * workspace's question is yes, and which fixed statement explains a yes
 * and which a no. All three are asked in one call, which answers each
 * without seeing the others, so the verdict keeps the reason that
 * explains its own answer and the two cannot disagree. A room turn's
 * verdict question also says what a room turn is, and the question
 * names only the parts of the evidence the judge is sent.
 */
export function score_questions(
	question: string,
	room_turn = false,
	with_trace = true,
) {
	const parts = with_trace
		? "its task, its result, each step's report and a digest of its tool calls"
		: 'its task and its result';

	return {
		verdict: {
			type: 'bool',
			instructions: `The state describes one finished run of an AI agent: ${parts}. ${room_turn ? room_turn_context : ''}Judge only from that evidence. ${question.trim()}`,
			criteria: {
				true: 'Yes, as far as the evidence shows.',
				false: 'No, or the evidence shows otherwise.',
			},
		},
		reason_if_yes: reason_question(question, 'yes'),
		reason_if_no: reason_question(question, 'no'),
	} as const;
}

/**
 * A verdict code can give without a judge: "Did what was asked" fails
 * a run that failed. Null when the judge has to answer.
 */
export function score_by_code(job: {
	builtin: string | null;
	status: string;
}): { status: 'fail'; reason: string } | null {
	return job.builtin === 'did_what_was_asked' &&
		job.status === 'failed'
		? { status: 'fail', reason: score_reasons.run_failed }
		: null;
}

const is_reason = (value: string): value is ScoreReason =>
	Object.hasOwn(score_reasons, value);

/**
 * Pass or fail and the reason, from classify@1's answers to
 * `score_questions`: the probability that the answer is yes, and the
 * statement chosen to explain a yes and a no; the one for the verdict
 * is kept. Null when there is no usable probability: a missing or
 * out-of-range one is never read as a fail.
 */
export function score_verdict(answer: {
	probability: number | undefined;
	if_yes: string | undefined;
	if_no: string | undefined;
}): { status: 'pass' | 'fail'; reason: string } | null {
	const { probability } = answer;

	if (
		probability === undefined ||
		!(probability >= 0 && probability <= 1)
	)
		return null;

	const pass = probability >= score_pass_probability;
	const choice = pass ? answer.if_yes : answer.if_no;

	const said =
		choice !== undefined && is_reason(choice)
			? score_reasons[choice]
			: 'The judge gave no reason.';

	return {
		status: pass ? 'pass' : 'fail',
		reason: `${said} (${Math.round(probability * 100)}% yes)`,
	};
}
