import type { RunPlan, RunStep, StepState } from '#lib/run/steps.js';
import type { RunStatus, StepResult } from '@werkerai/domain';

/** Where a step that has not reported stands. */
function unreported(
	status: RunStatus | null,
	next: boolean,
): StepState {
	if (status === 'running') return next ? 'running' : 'pending';

	if (status === 'done') return 'skipped';

	return status === 'cancelled' ? 'cancelled' : 'pending';
}

/**
 * A workflow's steps and how far its latest run got, from what the
 * steps reported. A step asked again keeps only its last report; a
 * question that was answered is being worked on while the run runs.
 * `status` is null when it has not run.
 */
export function step_plan(
	steps: readonly { name: string; instructions: string }[],
	results: readonly StepResult[],
	status: RunStatus | null,
): RunPlan {
	const last = new Map<number, StepResult>();

	for (const result of results) {
		const known = last.get(result.position);

		if (!known || result.resume >= known.resume)
			last.set(result.position, result);
	}

	const next = steps.findIndex(
		(_, position) => last.get(position)?.status !== 'done',
	);

	const planned = steps.map((step, position): RunStep => {
		const result = last.get(position);

		const answered =
			result?.status === 'needs_input' && status === 'running';

		const state =
			result && !answered
				? result.status
				: unreported(status, position === next);

		return {
			index: position + 1,
			name: step.name,
			instructions: step.instructions,
			state,
			output: result?.summary ?? null,
			error: state === 'done' ? null : (result?.reason ?? null),
			decision: null,
		};
	});

	return { generating: false, steps: planned };
}
