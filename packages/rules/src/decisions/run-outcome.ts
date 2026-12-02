import type { RunOutcomeLabel, ScoreTurn } from '@werkerai/domain';
import { settled_band } from './settled.ts';

/** What is stored about a stopped run that settles its outcome. */
export type OutcomeFacts = {
	readonly status: string;
	/** Its report reads as the quiet marker (`is_quiet`). */
	readonly quiet: boolean;
	/** It sent an ask to other members (a posted `factory_asks`). */
	readonly asked: boolean;
};

/**
 * The outcome code can tell without a classifier: failed, waiting on
 * the person, or quiet. Null when the classifier has to judge it.
 */
export function outcome_by_code(
	facts: OutcomeFacts,
): RunOutcomeLabel | null {
	if (facts.status === 'failed') return 'failed';

	if (facts.status === 'needs_input') return 'blocked';

	if (facts.status === 'done' && facts.quiet) return 'quiet';

	return null;
}

/**
 * classify@1's request for a done run code could not settle: the
 * request and the result only, and one judgment per question.
 */
export function outcome_request(state: {
	/** The task, or what a room turn was asked. */
	request: string | ScoreTurn;
	result: string;
	error: string;
}) {
	return {
		state,
		questions: {
			answered: {
				type: 'bool',
				instructions: 'Does `result` give what `request` asked for?',
				criteria: {
					true: 'It gives the answer, the finished work or the reply that was asked for.',
					false:
						'It leaves out what was asked for, only hands it on, or stops before it.',
				},
			},
			blocked: {
				type: 'bool',
				instructions:
					'Does `result` say the run stopped because something it needed was missing, broken or not allowed?',
				criteria: {
					true: 'It says it could not go on: a tool, file, access or piece of information it needed was missing, broken or refused.',
					false:
						'It finished, or it handed the work on, without being stopped by something missing.',
				},
			},
		},
	} as const;
}

const { yes, no } = settled_band;

/**
 * How long labelling a stopped run may take before it is left
 * unlabelled. The label's classifier call is added to the run's usage
 * within this time after the run stops.
 */
export const outcome_label_timeout_ms = 15_000;

/**
 * The outcome from the classifier's two answers. A run that sent an
 * ask is delegated only when it clearly did not answer: sending an ask
 * alongside a full answer is still answered. Unsettled answers leave
 * no label rather than a forced one.
 */
export function outcome_from_answers(
	facts: OutcomeFacts,
	answers: { answered: number; blocked: number },
): RunOutcomeLabel | null {
	if (answers.blocked >= yes) return 'blocked';

	if (answers.answered >= yes) return 'answered';

	if (facts.asked && answers.answered <= no) return 'delegated';

	return null;
}
