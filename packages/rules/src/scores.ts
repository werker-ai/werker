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

/**
 * classify@1's questions for one score: whether the answer to the
 * tenant's question is yes, and which fixed statement explains it.
 */
export function score_questions(question: string) {
	return {
		verdict: {
			type: 'bool',
			instructions: `The state describes one finished run of an AI agent: its task, its result, each step's report and a digest of its tool calls. Judge only from that evidence. ${question.trim()}`,
			criteria: {
				true: 'Yes, as far as the evidence shows.',
				false: 'No, or the evidence shows otherwise.',
			},
		},
		reason: {
			type: 'choice',
			instructions: `Which one statement best explains the answer to this question about the run? ${question.trim()}`,
			criteria: { ...score_reasons },
		},
	} as const;
}

const is_reason = (value: string): value is ScoreReason =>
	Object.hasOwn(score_reasons, value);

/**
 * Pass or fail and the reason, from classify@1's answers to
 * `score_questions`: the probability that the answer is yes, and the
 * statement it chose. Null when there is no usable probability: a
 * missing or out-of-range one is never read as a fail.
 */
export function score_verdict(answer: {
	probability: number | undefined;
	choice: string | undefined;
}): { status: 'pass' | 'fail'; reason: string } | null {
	const { probability, choice } = answer;

	if (
		probability === undefined ||
		!(probability >= 0 && probability <= 1)
	)
		return null;

	const said =
		choice !== undefined && is_reason(choice)
			? score_reasons[choice]
			: 'The judge gave no reason.';

	return {
		status: probability >= score_pass_probability ? 'pass' : 'fail',
		reason: `${said} (${Math.round(probability * 100)}% yes)`,
	};
}
