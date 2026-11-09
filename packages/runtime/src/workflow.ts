import type { Context } from '@earendil-works/chord';
import {
	configure,
	defineExtension,
	defineTask,
	defineTool,
	type ConversationId,
	type EntryRecord,
	type Harness,
} from '@earendil-works/pi-durable';
import { arr, obj, str } from '@earendil-works/pi-schema';
import type { WorkflowInput, WorkflowStep } from '@werkerai/domain';
import { workflow_step_problems } from '@werkerai/rules';

/** Either the steps to run, or a description to generate them from. */
export type WorkflowTaskInput = {
	steps?: readonly WorkflowStep[];
	description?: string;
};
type StepOutput = { name: string; output: string };
type Checkpoint =
	| {
			phase: 'generate';
			/** The conversation generating the steps, once created. */
			conversation?: ConversationId;
	  }
	| {
			phase: 'step';
			steps: readonly WorkflowStep[];
			index: number;
			outputs: StepOutput[];
			/** The child conversation running the current step. */
			conversation?: ConversationId;
	  };
export type WorkflowResult = { outputs: StepOutput[] };

export const workflow_task_kind = 'werker.workflow';

/** Durable storage for a generated workflow, outside the transcript. */
export type GeneratedWorkflowStore = {
	save(workflow: WorkflowInput): Promise<void>;
	load(): Promise<WorkflowInput | null>;
};

/**
 * The generator's brief. `abilities` says what step agents can do in
 * this run, from the tools it actually has, so generated steps plan
 * for them and nothing more.
 */
function generate_instructions(abilities: string) {
	return `You turn a description of work into a workflow for Werker.

A workflow is an ordered list of steps. Each step is run by its own AI agent, which receives the step's instructions and the outputs of every earlier step.

What step agents can do:
${abilities}

If the work cannot be done with what step agents can do (for example it needs access to a system they cannot reach), do not call define_workflow: reply in one or two sentences saying what is missing.

Otherwise call define_workflow once with the steps. Give each step a short name and self-contained instructions that say what to produce, using only what step agents can do. If define_workflow reports problems, fix them and call it again. Do not otherwise answer in prose.`;
}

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
 * A workflow as one durable task. An optional first phase generates
 * the steps from a description; each step is then an agent in a child
 * conversation the task owns. The checkpoint holds the steps, the step
 * index and the outputs so far, so a restart resumes where it was.
 */
export function workflow_extension(
	harness: () => Harness,
	text_of: (entry: EntryRecord) => string,
	log: (kind: string, text: string) => void,
	store: GeneratedWorkflowStore,
	/** What step agents can do in this run, for the generator. */
	abilities: string,
) {
	const define_workflow = defineTool({
		name: 'define_workflow',
		description:
			'Define the workflow: the ordered steps, each with a short name and self-contained instructions.',
		parameters: obj({
			steps: arr(obj({ name: str(), instructions: str() })),
		}),
		// Saving the same steps again is harmless.
		replay: 'safe',
		execute: async (args) => {
			const steps = args.steps.map((step) => ({
				name: step.name.trim(),
				instructions: step.instructions.trim(),
			}));
			const problems = workflow_step_problems(steps);
			if (problems.length) throw new Error(problems.join(' '));
			await store.save({ steps });
			return {
				output: [
					{ type: 'text', text: `Saved ${steps.length} steps.` },
				],
				control: { terminate: true },
			};
		},
	});
	const generate_extension = defineExtension({
		name: 'werker-generate',
		tools: [define_workflow],
	});

	const workflow_task = defineTask<
		WorkflowTaskInput,
		Checkpoint,
		WorkflowResult
	>({
		name: workflow_task_kind,
		version: 2,
		initial: (input) =>
			input.steps?.length
				? { phase: 'step', steps: input.steps, index: 0, outputs: [] }
				: { phase: 'generate' },
		phases: {
			generate: async (task, runtime, context: Context) => {
				const checkpoint = task.state.checkpoint;
				let conversation_id = checkpoint.conversation;
				if (!conversation_id) {
					await runtime.commit(async (tx) => {
						const created = await tx.createConversation({
							ownership: { kind: 'task', taskId: task.id },
						});
						// Only the define_workflow tool, and the generator's brief.
						await configure(tx, created.id, {
							extensions: [generate_extension],
							instructions: generate_instructions(abilities),
						});
						conversation_id = created.id;
						return {
							status: 'running',
							checkpoint: {
								phase: 'generate',
								conversation: created.id,
							},
						};
					}, context);
					log('step', 'generating workflow');
				} else {
					log('step', 'generating workflow (resumed)');
				}

				const handle = await runtime.conversation(
					conversation_id!,
					context,
				);
				if (!handle)
					throw new Error('Generation conversation missing');
				const submission = await handle.submit(
					{
						type: 'input',
						content: task.input.description ?? '',
						requestId: `${task.id}:generate`,
					},
					context,
				);
				const settled = await submission.wait(context);

				const workflow = await store.load();
				let problems = workflow
					? workflow_step_problems(workflow.steps)
					: ['No workflow was defined.'];
				// Without a workflow, the generator's answer says why.
				if (
					!workflow &&
					settled.status === 'done' &&
					settled.type === 'input'
				) {
					const generator = await harness().conversation(
						conversation_id!,
						context,
					);
					const page = await generator!.entries(
						{
							minEntryId: settled.answer,
							maxEntryId: settled.answer,
						},
						1,
						undefined,
						context,
					);
					const said = page.items[0] ? text_of(page.items[0]) : '';
					if (said) problems = [said];
				}
				if (!workflow || problems.length) {
					const reason = `Generation failed: ${problems.join(' ')}`;
					log('step', reason);
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'failed',
								error: { message: reason },
								result: { outputs: [] },
							},
						}),
						context,
					);
					return;
				}
				log(
					'generated',
					workflow.steps
						.map((s, i) => `${i + 1}. ${s.name}: ${s.instructions}`)
						.join('\n'),
				);
				await runtime.commit(
					() => ({
						status: 'running',
						checkpoint: {
							phase: 'step',
							steps: workflow.steps,
							index: 0,
							outputs: [],
						},
					}),
					context,
				);
			},
			step: async (task, runtime, context: Context) => {
				const checkpoint = task.state.checkpoint;
				const step = checkpoint.steps[checkpoint.index]!;
				const label = `step ${checkpoint.index + 1} "${step.name}"`;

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
					log('step', `${label} started`);
				} else {
					log('step', `${label} resumed`);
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
					log('step', `${label} failed: ${reason}`);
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
				log('step', `${label} done`);
				log('step-output', `${step.name}: ${output}`);

				const next = checkpoint.index + 1;
				await runtime.commit(
					() =>
						next < checkpoint.steps.length
							? {
									status: 'running',
									checkpoint: {
										phase: 'step',
										steps: checkpoint.steps,
										index: next,
										outputs,
									},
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
		workflow_task,
		extension: defineExtension({
			name: 'werker-workflow',
			tasks: [workflow_task],
		}),
		generate_extension,
	};
}
