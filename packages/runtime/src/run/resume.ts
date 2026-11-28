import type { RunForExecution } from '@werkerai/db';
import type { RunPause } from '@werkerai/domain';
import * as v from 'valibot';
import type { WorkflowTaskInput } from '../workflow.ts';

/** A workflow task's input, as far as finding its segment needs. */
export const with_segment = v.object({ segment: v.number() });

/** How much of each earlier question and answer a resumed run keeps. */
const history_text_limit = 4000;

/**
 * What a workflow task starts from: the description to generate from,
 * the steps, or (after the user answered) the step that asked. When
 * creation asked, before the work was saved, it is the description
 * again with the answers.
 */
export function task_input(
	run: RunForExecution,
	segment: number,
): WorkflowTaskInput {
	// Proposing a change by asking never stops for input, so it has one
	// segment.
	if (run.starter_change) return { starter: true, segment };

	if (segment === 0) {
		return run.generate
			? { description: run.instructions, segment }
			: { steps: run.workflow!.steps, segment };
	}

	const pause = run.pause;

	if (!pause || pause.answer === undefined) {
		throw new Error('The run was resumed without an answer');
	}

	if (run.generate && !run.workflow) {
		return {
			description: run.instructions,
			asked: {
				setup: pause.setup !== undefined,
				needs: pause.needs,
				answer: pause.answer,
				history: pause.history,
			},
			segment,
		};
	}

	if (!run.workflow) {
		throw new Error('The run was resumed without its steps');
	}

	return {
		steps: run.workflow.steps,
		resume: {
			index: pause.index,
			outputs: pause.outputs,
			needs: pause.needs,
			answer: pause.answer,
			history: pause.history,
		},
		segment,
	};
}

// Only explicit questions and answers are retained, never the private transcript.
// Bound both the count and size of earlier entries. The current answer remains
// intact until it becomes an earlier entry on a subsequent pause.
export function next_pause(
	previous: RunPause | null,
	index: number,
	needs: string,
	outputs: RunPause['outputs'],
): RunPause {
	const history =
		previous?.index === index && previous.answer !== undefined
			? [
					...(previous.history ?? []),
					{ needs: previous.needs, answer: previous.answer },
				]
					.slice(-10)
					.map((pair) => ({
						needs: pair.needs.slice(0, history_text_limit),
						answer: pair.answer.slice(0, history_text_limit),
					}))
			: [];

	if (history.length) return { index, needs, outputs, history };

	return { index, needs, outputs };
}
