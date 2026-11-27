import type { Context } from '@earendil-works/chord';
import type {
	ConversationId,
	PhaseHandler,
	RunningTask,
	TaskOutcome,
	TaskRuntime,
} from '@earendil-works/pi-durable';
import type { StepOutput, WorkflowStep } from '@werkerai/domain';
import type { WorkflowResult, WorkflowTaskInput } from './types.ts';

/**
 * Where the workflow task is: generating its steps, at one of them,
 * writing a factory's team, or proposing a change to a starter.
 */
export type Checkpoint =
	| {
			phase: 'generate';
			/** The conversation generating the steps, once created. */
			conversation?: ConversationId;
	  }
	| {
			phase: 'team';
			/** The conversation writing the team, once created. */
			conversation?: ConversationId;
	  }
	| {
			phase: 'starter';
			/** The conversation proposing the starter change, once created. */
			conversation?: ConversationId;
	  }
	| {
			phase: 'step';
			steps: readonly WorkflowStep[];
			index: number;
			outputs: readonly StepOutput[];
			/** The child conversation running the current step. */
			conversation?: ConversationId;
	  };

type At<Name extends Checkpoint['phase']> = Extract<
	Checkpoint,
	{ phase: Name }
>;

/** The handler of one phase of the workflow task. */
export type Phase<Name extends Checkpoint['phase']> = PhaseHandler<
	WorkflowTaskInput,
	At<Name>,
	Checkpoint,
	WorkflowResult,
	object
>;

/** What a phase handler is called with, to hand on to its parts. */
export type TaskRun<Name extends Checkpoint['phase']> = {
	task: RunningTask<WorkflowTaskInput, At<Name>, WorkflowResult>;
	runtime: TaskRuntime<
		WorkflowTaskInput,
		Checkpoint,
		WorkflowResult,
		object
	>;
	context: Context;
};

/**
 * Where a task starts: at its first or resumed step, at generation,
 * at the team, or at the starter change.
 */
export function initial_checkpoint(
	input: WorkflowTaskInput,
): Checkpoint {
	if (input.team) return { phase: 'team' };

	if (input.starter) return { phase: 'starter' };

	if (!input.steps?.length) return { phase: 'generate' };

	return {
		phase: 'step',
		steps: input.steps,
		index: input.resume?.index ?? 0,
		outputs: input.resume?.outputs ?? [],
	};
}

/** Ends the task with `outcome`; nothing of it runs afterwards. */
export function end_task(
	{
		runtime,
		context,
	}: Pick<TaskRun<Checkpoint['phase']>, 'runtime' | 'context'>,
	outcome: TaskOutcome<WorkflowResult>,
) {
	return runtime.commit(
		() => ({ status: 'terminal', outcome }),
		context,
	);
}
