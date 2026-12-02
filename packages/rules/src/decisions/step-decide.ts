import type { StepDecide, StepDecideAction } from '@werkerai/domain';
import { clip_ends } from './score-evidence.ts';
import { settled_answer, type SettledAnswer } from './settled.ts';

/** Longest step result the question is asked about; ends are kept. */
export const step_decide_result_limit = 6000;

/**
 * The decide question, asked of classify@1 after a step is done. Lean
 * state: the step's name and its result, nothing else from the run.
 * One judgment, written by the person; code decides with
 * `step_decision`.
 */
export function step_decide_request(
	decide: StepDecide,
	step: { name: string; summary: string },
) {
	return {
		state: {
			step: step.name,
			result: clip_ends(step.summary, step_decide_result_limit),
		},
		questions: {
			answer: {
				type: 'bool',
				instructions: `About \`result\`, what step \`step\` reported: ${decide.question.trim()}`,
				criteria: {
					true: decide.if_true.trim(),
					false: decide.if_false.trim(),
				},
			},
		},
	} as const;
}

/** Which way a decide question went. */
export type StepDecision =
	| { action: StepDecideAction; answer: 'none'; probability: null }
	| {
			action: StepDecideAction;
			answer: SettledAnswer;
			probability: number;
	  };

/**
 * What the workflow does after the step. A clear yes takes the
 * person's action for yes, a clear no theirs for no; an unsettled
 * answer or none at all (no classifier, a failed or timed-out call)
 * goes on, as a workflow without the question would.
 */
export function step_decision(
	decide: StepDecide,
	probability: number | null,
): StepDecision {
	if (probability === null)
		return { action: 'go_on', answer: 'none', probability };

	const answer = settled_answer(probability);

	const actions: Record<SettledAnswer, StepDecideAction> = {
		yes: decide.on_yes,
		no: decide.on_no,
		unsettled: 'go_on',
	};

	return { action: actions[answer], answer, probability };
}

/**
 * The position the workflow moves to after the step at `position`;
 * null when the run ends there. Going on stops before a for_each step,
 * which the run never runs itself (its jobs are queued instead).
 * Skipping passes over the next step; when nothing runnable is after
 * it, the run ends.
 */
export function step_after(
	steps: readonly { for_each?: number | null | undefined }[],
	position: number,
	action: StepDecideAction = 'go_on',
): number | null {
	if (action === 'stop') return null;

	const target = position + (action === 'skip_next' ? 2 : 1);
	const next = steps[target];

	return next && next.for_each == null ? target : null;
}

const action_text: Record<StepDecideAction, string> = {
	go_on: 'went on',
	skip_next: 'skipped the next step',
	stop: 'stopped the run',
};

/**
 * The activity line for a decision: which way it went and why, with
 * the probability when there was one.
 */
export function step_decision_text(
	decision: StepDecision,
	why: string | null = null,
) {
	const done = action_text[decision.action];

	if (decision.answer === 'none')
		return `no answer${why ? ` (${why})` : ''}: ${done}`;

	return `${decision.answer} (${decision.probability.toFixed(2)}): ${done}`;
}
