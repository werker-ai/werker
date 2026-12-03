import {
	configure,
	type ConversationId,
	type EntryId,
} from '@earendil-works/pi-durable';
import type { RunEventData, WorkflowStep } from '@werkerai/domain';
import { failure_reason } from '../failure.ts';
import { end_task, type Phase, type TaskRun } from '../task.ts';
import type { StepReport, WorkflowDependencies } from '../types.ts';
import { prompt_for, step_instructions } from './brief.ts';
import { position_after_step } from './decide.ts';
import { required_files } from './handoff.ts';
import type { CurrentStep, StepTools } from './tools.ts';

const step_turn_limit = 24;

/** One run of the phase: the step it is at, and its name in the log. */
type Turn = {
	run: TaskRun<'step'>;
	step: WorkflowStep;
	label: string;
};

/** What a step event says changed, for views. */
function changed(
	{ run, step }: Turn,
	change: Extract<RunEventData, { type: 'step' }>['change'],
	reason?: string,
): RunEventData {
	const data = {
		type: 'step',
		index: run.task.state.checkpoint.index,
		name: step.name,
		change,
	} as const;

	return reason ? { ...data, reason } : data;
}

function current_step(
	steps: readonly WorkflowStep[],
	position: number,
): CurrentStep {
	const step = steps[position]!;
	const next = steps[position + 1];

	return {
		position,
		name: step.name,
		required_files: required_files(step.instructions),
		...(step.agent?.id && { agent_id: step.agent.id }),
		// It lists the items its jobs run for.
		...(next?.for_each && { lists_for: next }),
	};
}

/**
 * This step's conversation, created once; the checkpoint keeps its ID
 * so a rerun of the phase finds it again.
 */
async function step_conversation(
	{ equipment, room, log, sandbox_note, store }: WorkflowDependencies,
	{ step_extension }: StepTools,
	turn: Turn,
): Promise<ConversationId> {
	const { task, runtime, context } = turn.run;
	const { step, label } = turn;
	const checkpoint = task.state.checkpoint;
	let conversation_id = checkpoint.conversation;

	if (conversation_id) {
		log('step', `${label} resumed`, changed(turn, 'resumed'));

		return conversation_id;
	}

	// The agent's saved procedure, read once before the
	// conversation exists so replays see the same brief.
	const saved_procedure = step.agent?.id
		? await equipment.load(step.agent.id)
		: null;

	// What its sandbox's image has, read once for the same reason. A
	// failure to read it is not worth failing the step over.
	const image_note =
		(await sandbox_note?.().catch(() => null)) ?? null;

	// What was agreed in the brief the work was shaped with, read
	// once too. Work saved without one has none.
	const brief = (await store.load().catch(() => null))?.brief ?? null;

	await runtime.commit(async (tx) => {
		const created = await tx.createConversation({
			ownership: { kind: 'task', taskId: task.id },
		});

		// The step runs as its agent: the agent's standing
		// instructions, its equipment and the tools every step
		// has, plus finish_step to report how it went.
		await configure(tx, created.id, {
			extensions: { add: [step_extension] },
			...(!room && { maxTurns: step_turn_limit }),
			instructions:
				(room ? `${room.instructions}\n\n` : '') +
				step_instructions(
					step.agent,
					saved_procedure,
					image_note,
					brief,
				),
		});
		conversation_id = created.id;

		return {
			status: 'running',
			checkpoint: { ...checkpoint, conversation: created.id },
		};
	}, context);
	log('step', `${label} started`, changed(turn, 'started'));

	return conversation_id!;
}

/**
 * The report of a step that answered in prose without calling
 * finish_step: done, with that answer as its summary.
 */
async function prose_report(
	{ harness, answer_of, reports }: WorkflowDependencies,
	{ run, step }: Turn,
	conversation_id: ConversationId,
	answer: EntryId,
): Promise<StepReport> {
	const child = await harness().conversation(
		conversation_id,
		run.context,
	);

	const page = await child!.entries(
		{ minEntryId: answer, maxEntryId: answer },
		1,
		undefined,
		run.context,
	);

	const report: StepReport = {
		status: 'done',
		summary: page.items[0] ? answer_of(page.items[0]) : '',
		files: required_files(step.instructions),
		reason: null,
		procedure: null,
		account: null,
	};

	await reports.save(
		run.task.state.checkpoint.index,
		step.name,
		report,
	);

	return report;
}

/** Ends the run as failed; the outputs of earlier steps are kept. */
async function step_failed(
	{ log }: WorkflowDependencies,
	turn: Turn,
	reason: string | null,
) {
	log(
		'step',
		`${turn.label} failed: ${reason}`,
		changed(turn, 'failed', reason ?? undefined),
	);
	await end_task(turn.run, {
		status: 'failed',
		error: { message: `Step "${turn.step.name}" failed: ${reason}` },
		result: { outputs: turn.run.task.state.checkpoint.outputs },
	});
}

/** Ends the task paused at this step, which starts again with the answer. */
async function step_needs_input(
	{ log }: WorkflowDependencies,
	turn: Turn,
	needs: string,
) {
	const checkpoint = turn.run.task.state.checkpoint;

	log(
		'step',
		`${turn.label} needs input: ${needs}`,
		changed(turn, 'needs_input', needs),
	);
	await end_task(turn.run, {
		status: 'completed',
		result: {
			outputs: checkpoint.outputs,
			paused: { index: checkpoint.index, needs },
		},
	});
}

/**
 * Keeps the step's output and moves to the next step (or the one its
 * decide question chose), or completes.
 */
async function step_done(
	dependencies: WorkflowDependencies,
	turn: Turn,
	report: StepReport,
) {
	const { log } = dependencies;
	const { step, label } = turn;
	const { task, runtime, context } = turn.run;
	const checkpoint = task.state.checkpoint;

	const outputs = [
		...checkpoint.outputs,
		{
			name: step.name,
			summary: report.summary,
			files: report.files,
		},
	];

	log('step', `${label} done`, changed(turn, 'done'));
	log('step-output', `${step.name}: ${report.summary}`, {
		type: 'step_output',
		index: checkpoint.index,
		name: step.name,
		summary: report.summary,
	});

	const next = await position_after_step(
		dependencies,
		checkpoint.steps,
		checkpoint.index,
		report.summary,
	);

	await runtime.commit(
		() =>
			next !== null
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
}

/**
 * One step of the workflow: its agent works in a conversation of its
 * own until it reports. It ends by moving on with the step's output,
 * by pausing for the person's input, or by failing.
 */
export function step_phase(
	dependencies: WorkflowDependencies,
	tools: StepTools,
): Phase<'step'> {
	const { spans, reports } = dependencies;

	return async (task, runtime, context) => {
		const checkpoint = task.state.checkpoint;
		const step = checkpoint.steps[checkpoint.index]!;

		const turn: Turn = {
			run: { task, runtime, context },
			step,
			label: `step ${checkpoint.index + 1} "${step.name}"`,
		};

		// Before anything else: a restarted phase replays its model
		// call, and the step's tools must act for this step by then.
		const current = current_step(checkpoint.steps, checkpoint.index);

		tools.set_current(current);

		// The step that asked for input gets the answer.
		const resume = task.input.resume;

		const answered =
			resume && resume.index === checkpoint.index
				? resume
				: undefined;

		const conversation_id = await step_conversation(
			dependencies,
			tools,
			turn,
		);

		const handle = await runtime.conversation(
			conversation_id,
			context,
		);

		if (!handle) throw new Error('Step conversation missing');

		spans?.conversation(conversation_id, {
			kind: 'step',
			position: checkpoint.index,
		});

		const submission = await handle.submit(
			{
				type: 'input',
				content: prompt_for(
					step,
					checkpoint.outputs,
					answered,
					current.lists_for,
				),
				requestId: `${task.id}:step:${checkpoint.index}`,
			},
			context,
		);

		const settled = await submission.wait(context);
		// The step's turns are done, however it ended.
		await spans?.ended(conversation_id);

		if (settled.status !== 'done' || settled.type !== 'input')
			return step_failed(
				dependencies,
				turn,
				'reason' in settled && settled.reason === 'turn_limit'
					? `No completion report after ${step_turn_limit} tool rounds. See the step trace for its last action.`
					: failure_reason(settled),
			);

		// The step's report; a step that answered in prose without
		// reporting is taken as done with that answer.
		const report =
			(await reports.load(checkpoint.index)) ??
			(await prose_report(
				dependencies,
				turn,
				conversation_id,
				settled.answer,
			));

		if (report.status === 'failed')
			return step_failed(dependencies, turn, report.reason);

		if (report.status === 'needs_input')
			return step_needs_input(
				dependencies,
				turn,
				report.reason ?? '',
			);

		return step_done(dependencies, turn, report);
	};
}
