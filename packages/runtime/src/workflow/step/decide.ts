import type { WorkflowStep } from '@werkerai/domain';
import {
	step_after,
	step_decide_request,
	step_decision,
	step_decision_text,
} from '@werkerai/rules';
import type { StepDecider, WorkflowDependencies } from '../types.ts';

/**
 * The position to run after a done step; null when the run ends. A
 * step with a decide question asks it about its result, and code
 * decides from the answer (`step_decision`); without one, the next
 * step. Which way it went and why is in the run's activity, and a
 * skipped step says so.
 */
export async function position_after_step(
	{ decide, log }: Pick<WorkflowDependencies, 'decide' | 'log'>,
	steps: readonly WorkflowStep[],
	position: number,
	summary: string,
): Promise<number | null> {
	const step = steps[position]!;

	if (!step.decide) return step_after(steps, position);

	const asked: Awaited<ReturnType<StepDecider>> = decide
		? await decide(
				step_decide_request(step.decide, {
					name: step.name,
					summary,
				}),
			)
		: { probability: null, why: 'no classifier for this run' };

	const decision = step_decision(step.decide, asked.probability);
	const text = step_decision_text(decision, asked.why);

	log(
		'step',
		`step ${position + 1} "${step.name}" decided: ${text}`,
		{
			type: 'step',
			index: position,
			name: step.name,
			change: 'decided',
			reason: text,
		},
	);

	const skipped = steps[position + 1];

	if (decision.action === 'skip_next' && skipped)
		log('step', `step ${position + 2} "${skipped.name}" skipped`, {
			type: 'step',
			index: position + 1,
			name: skipped.name,
			change: 'skipped',
			reason: `step ${position + 1} decided: ${text}`,
		});

	return step_after(steps, position, decision.action);
}
