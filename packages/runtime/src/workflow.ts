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
import { arr, obj, oneOf, opt, str } from '@earendil-works/pi-schema';
import type {
	GeneratedWorkflow,
	StepOutput,
	StepStatus,
	WorkflowInput,
	WorkflowStep,
} from '@werkerai/domain';
import {
	generated_workflow_problems,
	workflow_step_problems,
} from '@werkerai/rules';

/**
 * Either the steps to run, or a description to generate them from.
 * `resume` continues a run that stopped for input, from the step that
 * asked. `segment` counts those resumes, so each gets its own task.
 */
export type WorkflowTaskInput = {
	steps?: readonly WorkflowStep[];
	description?: string;
	resume?: {
		index: number;
		outputs: readonly StepOutput[];
		needs: string;
		answer: string;
	};
	segment?: number;
};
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
			outputs: readonly StepOutput[];
			/** The child conversation running the current step. */
			conversation?: ConversationId;
	  };
/**
 * The outputs of the steps that finished. `paused` when a step stopped
 * for input: which one, and what it needs.
 */
export type WorkflowResult = {
	outputs: readonly StepOutput[];
	paused?: { index: number; needs: string };
};

/** How a step reported its end with `finish_step`. */
export type StepReport = {
	status: StepStatus;
	/** Markdown. */
	summary: string;
	/** Sandbox paths of files to keep. */
	files: readonly string[];
	/** What it needs from the user, or why it failed. */
	reason: string | null;
};

/** Durable storage for step reports, outside the transcript. */
export type StepReports = {
	/**
	 * Saves a step's report and copies its files out of the sandbox.
	 * Throws a message the model can act on when a file cannot be kept.
	 */
	save(
		position: number,
		name: string,
		report: StepReport,
	): Promise<void>;
	load(position: number): Promise<StepReport | undefined>;
};

export const workflow_task_kind = 'werker.workflow';

/**
 * Durable storage for a generated workflow, outside the transcript:
 * `save` keeps the agents and workflow the generator defined, and
 * `load` returns the steps to run, each with its agent.
 */
export type GeneratedWorkflowStore = {
	save(workflow: GeneratedWorkflow): Promise<void>;
	load(): Promise<WorkflowInput | null>;
};

/**
 * The generator's brief. `abilities` says what step agents can do in
 * this run, from the tools it actually has, so generated steps plan
 * for them and nothing more.
 */
function generate_instructions(abilities: string) {
	return `You turn a description of work into a saved agent or workflow for Werker, which immediately runs.

Choose the simplest useful approach. Set kind "agent" for one coherent job: one agent can reason, make many tool calls, write files, and check its own work. Several actions do not by themselves need a workflow. Set kind "workflow" when explicit stages, handoffs, distinct responsibilities or independent verification make the work better. The same agent may serve several workflow steps. Do not invent stages just to make a workflow.

Represent an agent as exactly one agent and one step containing its task. A workflow is a short name, the agents it needs, and an ordered list of steps. An agent is one job: a short name and standing instructions describing its role and how it works. Each step is a task done by one of the agents, in its own conversation; it receives the step's instructions and the outputs of every earlier step. Several steps can use the same agent.

What step agents can do:
${abilities}

If the work cannot be done with what step agents can do (for example it needs access to a system they cannot reach), do not call define_workflow: reply in one or two sentences saying what is missing.

If the description leaves out something only the person who asked can give (for example which website or file), still define the workflow for the real work. Do not make a step whose task is to point out what is missing: the step that needs it asks the person and waits for the answer.

Otherwise call define_workflow once with kind, a name for the saved agent or workflow, the agents and the steps. Give each agent a short name and instructions for its role, not a particular task. Give each step a short name, the name of the agent that does it, and self-contained instructions that say what to produce, using only what step agents can do. Define only agents that a step uses. If define_workflow reports problems, fix them and call it again. Do not otherwise answer in prose.`;
}

/**
 * Why a model run ended without an answer: its reason, and the
 * provider's error text when there is one (`model_error`).
 */
function failure_reason(settled: {
	status: string;
	reason?: unknown;
	detail?: unknown;
}) {
	const reason =
		typeof settled.reason === 'string' && settled.reason
			? settled.reason
			: settled.reason
				? JSON.stringify(settled.reason)
				: settled.status;
	if (settled.detail === undefined || settled.detail === null)
		return reason;
	const detail =
		typeof settled.detail === 'string'
			? settled.detail
			: JSON.stringify(settled.detail);
	return `${reason}: ${detail}`;
}

/** How every step ends, appended to its agent's instructions. */
const finishing = `When the task is done, or cannot be done, call finish_step once. It ends the step.
- status "done": summary is the result in markdown, for the next step and the person who asked. Put long or tabular output in files under /work and list their paths in files; say in the summary what each file holds. In the summary you can use a \`\`\`csv block for a small table, a \`\`\`chart block for a chart (JSON: {"type": "bar" | "line" | "area", "data": [{...}], "x": "<key>", "y": ["<key>", ...], "title": "..."}), and a \`\`\`file block holding one listed path to show that file.
- status "needs_input": you are missing something only the person who asked can give (for example which website to check). reason says exactly what you need, as a question. Do not guess or invent it. The run waits for their answer and this step starts again with it.
- status "failed": the task cannot be done with what you have. reason says why.
Do not report done when you did not do the work.`;

function step_instructions(agent: WorkflowStep['agent']) {
	return agent
		? `You are the "${agent.name}" agent in a Werker workflow.\n\n${agent.instructions}\n\n${finishing}`
		: `You do one step of a Werker workflow.\n\n${finishing}`;
}

/** What later steps see of an earlier one. */
function output_text(output: StepOutput) {
	const files = output.files.length
		? `\n\nFiles: ${output.files.join(', ')}`
		: '';
	return `## Output of step "${output.name}"\n\n${output.summary}${files}`;
}

function prompt_for(
	step: WorkflowStep,
	outputs: readonly StepOutput[],
	answered?: { needs: string; answer: string },
): string {
	const earlier = outputs.map(output_text).join('\n\n');
	const parts = [step.instructions];
	if (earlier) parts.push(`Earlier steps produced:\n\n${earlier}`);
	if (answered) {
		parts.push(
			`This step stopped earlier to ask: ${answered.needs}\nThe answer: ${answered.answer}`,
		);
	}
	return parts.join('\n\n');
}

/**
 * A workflow as one durable task. An optional first phase generates
 * the steps from a description; each step is then an agent in a child
 * conversation the task owns. The checkpoint holds the steps, the step
 * index and the outputs so far, so a restart resumes where it was.
 */
export function workflow_extension({
	harness,
	answer_of,
	log,
	store,
	reports,
	abilities,
}: {
	harness: () => Harness;
	/** An answer's text, with its line breaks. */
	answer_of: (entry: EntryRecord) => string;
	log: (kind: string, text: string) => void;
	store: GeneratedWorkflowStore;
	reports: StepReports;
	/** What step agents can do in this run, for the generator. */
	abilities: string;
}) {
	// The step running now. Steps run one at a time, and a restarted
	// phase sets it again before its model call is replayed.
	let current: { position: number; name: string } | null = null;

	const finish_step = defineTool({
		name: 'finish_step',
		description:
			'End this step and report how it went: done with a markdown summary and any files under /work to keep; needs_input with the question only the person who asked can answer; or failed with why.',
		parameters: obj({
			status: oneOf(['done', 'needs_input', 'failed']),
			summary: str(),
			files: opt(arr(str())),
			reason: opt(str()),
		}),
		// Saving the same report again replaces it, files included.
		replay: 'safe',
		execute: async (args) => {
			if (!current) throw new Error('No step is running.');
			const report: StepReport = {
				status: args.status,
				summary: args.summary.trim(),
				files: [
					...new Set(
						(args.files ?? [])
							.map((file) => file.trim())
							.filter(Boolean),
					),
				],
				reason: args.reason?.trim() || null,
			};
			if (report.status === 'done' && !report.summary) {
				throw new Error('A done step needs a summary.');
			}
			if (report.status !== 'done' && !report.reason) {
				throw new Error(
					report.status === 'needs_input'
						? 'Say what you need in reason, as a question.'
						: 'Say why the step failed in reason.',
				);
			}
			await reports.save(current.position, current.name, report);
			return {
				output: [
					{ type: 'text', text: `Reported ${report.status}.` },
				],
				control: { terminate: true },
			};
		},
	});
	const step_extension = defineExtension({
		name: 'werker-step',
		tools: [finish_step],
	});

	const define_workflow = defineTool({
		name: 'define_workflow',
		description:
			'Save an agent or workflow and start its work. Choose kind agent for one coherent job (one agent and one task); workflow for useful staged coordination. Supply its name, agents with standing instructions, and tasks as ordered steps.',
		parameters: obj({
			// Optional for replaying generations started before kind existed.
			kind: opt(oneOf(['agent', 'workflow'])),
			name: str(),
			agents: arr(obj({ name: str(), instructions: str() })),
			steps: arr(
				obj({ name: str(), agent: str(), instructions: str() }),
			),
		}),
		// Saving the same steps again is harmless.
		replay: 'safe',
		execute: async (args) => {
			const workflow: GeneratedWorkflow = {
				kind: args.kind ?? 'workflow',
				name: args.name.trim(),
				agents: args.agents.map((agent) => ({
					name: agent.name.trim(),
					instructions: agent.instructions.trim(),
				})),
				steps: args.steps.map((step) => ({
					name: step.name.trim(),
					agent: step.agent.trim(),
					instructions: step.instructions.trim(),
				})),
			};
			const problems = generated_workflow_problems(workflow);
			if (problems.length) throw new Error(problems.join(' '));
			await store.save(workflow);
			return {
				output: [
					{
						type: 'text',
						text: `Saved ${workflow.agents.length} agents and ${workflow.steps.length} steps.`,
					},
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
		version: 3,
		initial: (input) =>
			input.resume && input.steps?.length
				? {
						phase: 'step',
						steps: input.steps,
						index: input.resume.index,
						outputs: input.resume.outputs,
					}
				: input.steps?.length
					? {
							phase: 'step',
							steps: input.steps,
							index: 0,
							outputs: [],
						}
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
					log('step', 'generating work');
				} else {
					log('step', 'generating work (resumed)');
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
				// The model call itself failed: say why.
				if (
					!workflow &&
					(settled.status !== 'done' || settled.type !== 'input')
				) {
					problems = [failure_reason(settled)];
				}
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
					const said = page.items[0] ? answer_of(page.items[0]) : '';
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
					'agents',
					[
						...new Map(
							workflow.steps.flatMap((s) =>
								s.agent ? [[s.agent.name, s.agent] as const] : [],
							),
						).values(),
					]
						.map((a) => `${a.name}: ${a.instructions}`)
						.join('\n'),
				);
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
				current = { position: checkpoint.index, name: step.name };
				// The step that asked for input gets the answer.
				const resume = task.input.resume;
				const answered =
					resume && resume.index === checkpoint.index
						? resume
						: undefined;

				// Create this step's conversation once; the checkpoint keeps
				// its ID so a rerun of this phase finds it again.
				let conversation_id = checkpoint.conversation;
				if (!conversation_id) {
					await runtime.commit(async (tx) => {
						const created = await tx.createConversation({
							ownership: { kind: 'task', taskId: task.id },
						});
						// The step runs as its agent: the agent's standing
						// instructions and the tools every step has, plus
						// finish_step to report how it went.
						await configure(tx, created.id, {
							extensions: { add: [step_extension] },
							instructions: step_instructions(step.agent),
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
						content: prompt_for(step, checkpoint.outputs, answered),
						requestId: `${task.id}:step:${checkpoint.index}`,
					},
					context,
				);
				const settled = await submission.wait(context);

				if (settled.status !== 'done' || settled.type !== 'input') {
					const reason = failure_reason(settled);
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

				// The step's report; a step that answered in prose without
				// reporting is taken as done with that answer.
				let report = await reports.load(checkpoint.index);
				if (!report) {
					const child = await harness().conversation(
						conversation_id!,
						context,
					);
					const page = await child!.entries(
						{
							minEntryId: settled.answer,
							maxEntryId: settled.answer,
						},
						1,
						undefined,
						context,
					);
					report = {
						status: 'done',
						summary: page.items[0] ? answer_of(page.items[0]) : '',
						files: [],
						reason: null,
					};
					await reports.save(checkpoint.index, step.name, report);
				}

				if (report.status === 'failed') {
					log('step', `${label} failed: ${report.reason}`);
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'failed',
								error: {
									message: `Step "${step.name}" failed: ${report.reason}`,
								},
								result: { outputs: checkpoint.outputs },
							},
						}),
						context,
					);
					return;
				}
				if (report.status === 'needs_input') {
					const needs = report.reason ?? '';
					log('step', `${label} needs input: ${needs}`);
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'completed',
								result: {
									outputs: checkpoint.outputs,
									paused: { index: checkpoint.index, needs },
								},
							},
						}),
						context,
					);
					return;
				}

				const outputs = [
					...checkpoint.outputs,
					{
						name: step.name,
						summary: report.summary,
						files: report.files,
					},
				];
				log('step', `${label} done`);
				log('step-output', `${step.name}: ${report.summary}`);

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
		step_extension,
	};
}
