import type { Context } from '@earendil-works/chord';
import {
	defineExtension,
	defineTask,
	type ConversationId,
	type EntryRecord,
	type Harness,
} from '@earendil-works/pi-durable';

export type WorkflowStep = { name: string; instructions: string };
export type WorkflowInput = { steps: WorkflowStep[] };
type StepOutput = { name: string; output: string };
type Checkpoint = {
	phase: 'step';
	index: number;
	outputs: StepOutput[];
	/** The child conversation running the current step, once created. */
	conversation?: ConversationId;
};
export type WorkflowResult = { outputs: StepOutput[] };

export const WORKFLOW_TASK = 'werker.workflow';

function prompt_for(
	step: WorkflowStep,
	outputs: StepOutput[],
): string {
	const earlier = outputs
		.map((o) => `## Output of step "${o.name}"\n\n${o.output}`)
		.join('\n\n');
	return earlier
		? `${step.instructions}\n\nEarlier steps produced:\n\n${earlier}`
		: step.instructions;
}

/**
 * A workflow as one durable task: each step is an agent in a child
 * conversation the task owns. The checkpoint holds the step index and
 * the outputs so far, so a restart resumes at the current step.
 */
export function workflow_extension(
	harness: () => Harness,
	text_of: (entry: EntryRecord) => string,
	log: (kind: string, text: string) => void,
) {
	const Workflow = defineTask<
		WorkflowInput,
		Checkpoint,
		WorkflowResult
	>({
		name: WORKFLOW_TASK,
		version: 1,
		initial: () => ({ phase: 'step', index: 0, outputs: [] }),
		phases: {
			step: async (task, runtime, context: Context) => {
				const checkpoint = task.state.checkpoint;
				const step = task.input.steps[checkpoint.index]!;

				// Create this step's conversation once; the checkpoint keeps
				// its ID so a rerun of this phase finds it again.
				let conversation_id = checkpoint.conversation;
				if (!conversation_id) {
					await runtime.commit(async (tx) => {
						const created = await tx.createConversation({
							ownership: { kind: 'task', taskId: task.id },
						});
						conversation_id = created.id;
						return {
							status: 'running',
							checkpoint: { ...checkpoint, conversation: created.id },
						};
					}, context);
					log(
						'step',
						`step ${checkpoint.index + 1} "${step.name}" started`,
					);
				} else {
					log(
						'step',
						`step ${checkpoint.index + 1} "${step.name}" resumed`,
					);
				}

				const handle = await runtime.conversation(
					conversation_id!,
					context,
				);
				if (!handle) throw new Error('Step conversation missing');
				const submission = await handle.submit(
					{
						type: 'input',
						content: prompt_for(step, checkpoint.outputs),
						requestId: `${task.id}:step:${checkpoint.index}`,
					},
					context,
				);
				const settled = await submission.wait(context);

				if (settled.status !== 'done' || settled.type !== 'input') {
					const reason =
						'reason' in settled
							? String(settled.reason)
							: settled.status;
					log(
						'step',
						`step ${checkpoint.index + 1} "${step.name}" failed: ${reason}`,
					);
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'failed',
								error: {
									message: `Step "${step.name}" failed: ${reason}`,
								},
								result: { outputs: checkpoint.outputs },
							},
						}),
						context,
					);
					return;
				}

				const child = await harness().conversation(
					conversation_id!,
					context,
				);
				const page = await child!.entries(
					{ minEntryId: settled.answer, maxEntryId: settled.answer },
					1,
					undefined,
					context,
				);
				const output = page.items[0] ? text_of(page.items[0]) : '';
				const outputs = [
					...checkpoint.outputs,
					{ name: step.name, output },
				];
				log(
					'step',
					`step ${checkpoint.index + 1} "${step.name}" done`,
				);
				log('step-output', `${step.name}: ${output}`);

				const next = checkpoint.index + 1;
				await runtime.commit(
					() =>
						next < task.input.steps.length
							? {
									status: 'running',
									checkpoint: { phase: 'step', index: next, outputs },
								}
							: {
									status: 'terminal',
									outcome: {
										status: 'completed',
										result: { outputs },
									},
								},
					context,
				);
			},
		},
		abort: (_task, runtime, context) =>
			runtime.commit(
				() => ({
					status: 'terminal',
					outcome: { status: 'aborted' },
				}),
				context,
			),
	});

	return {
		Workflow,
		extension: defineExtension({
			name: 'werker-workflow',
			tasks: [Workflow],
		}),
	};
}
