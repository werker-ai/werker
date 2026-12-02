import type {
	Conversation,
	ConversationWatch,
} from '@earendil-works/pi-durable';
import { pause_run } from '@werkerai/db';
import { next_shaping } from '@werkerai/rules';
import * as v from 'valibot';
import { record_totals_after_run } from '../loops/totals.ts';
import {
	workflow_task_kind,
	type WorkflowResult,
	type WorkflowTaskInput,
} from '../workflow.ts';
import { answer_of, log } from './events.ts';
import type { RunEnding } from './finish.ts';
import { next_pause, task_input, with_segment } from './resume.ts';
import type { RunScope } from './scope.ts';
import type { RunSetup } from './setup/setup.ts';

/**
 * The run's workflow task for this segment. One task per segment: the
 * first run, then each resume after input. Created once; after a
 * restart, found again.
 */
function segment_task(
	scope: RunScope,
	{ run, workflow_task }: RunSetup,
	root: Conversation,
) {
	const segment = run.resumes;

	return root.commit(async (tx) => {
		const existing = (
			await tx.scanTasks({ kind: workflow_task_kind }, 100)
		).items.find(
			(item) =>
				(v.is(with_segment, item.input) ? item.input.segment : 0) ===
				segment,
		);

		if (existing) return existing.id;
		const input: WorkflowTaskInput = task_input(run, segment);

		return tx.createTask(workflow_task, input, {
			ownership: { kind: 'conversation' },
		});
	}, scope.context);
}

/** A workflow task's result when a step, or creation, stopped for input. */
type Paused = WorkflowResult & {
	paused: NonNullable<WorkflowResult['paused']>;
};

/** The watch on the root conversation, stopped once the run has settled. */
type Watch = Pick<ConversationWatch, 'stop'>;

/**
 * Leaves the run waiting for the user. The sandbox stays: its files
 * are the run's work so far.
 */
async function wait_for_input(
	scope: RunScope,
	{ run, settings }: RunSetup,
	{ held }: RunEnding,
	{ outputs, paused }: Paused,
) {
	const { db, workspace_id, run_id, run_attempts, events } = scope;

	const { index, needs, questions, setup, brief, kind, offers } =
		paused;

	events.record('status', `needs input: ${needs}`);
	await events.flushed();
	await held.save_usage();

	const pause = next_pause(run.pause, index, needs, outputs);

	await pause_run(
		db,
		workspace_id,
		run_id,
		// Creation asked: its questions, one per field. Or it stopped
		// with a brief to approve, or for what is not set up. Where
		// shaping stands is kept from one creation stop to the next.
		{
			...pause,
			...(questions && { questions }),
			...(setup && { setup }),
			...(offers && { offers }),
			...(index === -1 && {
				shaping: next_shaping(run.pause?.shaping, {
					questions,
					brief,
					kind,
				}),
			}),
		},
		run_attempts,
	);

	// Its files stay; it starts again when the run resumes.
	if (settings.sandbox_stop_waiting && held.sandbox) {
		await held.sandbox
			.stop()
			.catch((cause: unknown) =>
				log(
					run_id,
					`sandbox stop failed: ${cause instanceof Error ? cause.message : String(cause)}`,
				),
			);
	}

	// What it has spent so far; written again when it ends.
	await record_totals_after_run(db, workspace_id, run_id);
}

/**
 * A run with a workflow, or one to generate: waits for this segment's
 * task, then pauses the run for input, or finishes it done or failed.
 */
export async function settle_workflow(
	scope: RunScope,
	setup: RunSetup,
	ending: RunEnding,
	root: Conversation,
	watch: Watch,
) {
	const { harness } = setup;
	const task_id = await segment_task(scope, setup, root);

	const settled = await harness.waitForTask(
		// SAFETY: task_id is the workflow task found or created just
		// above; the commit returns it without its result type.
		task_id as Parameters<
			typeof harness.waitForTask<WorkflowResult>
		>[0],
		scope.context,
	);

	await watch.stop();
	const outcome = settled.state.outcome;

	if (outcome.status === 'completed' && outcome.result.paused) {
		await wait_for_input(scope, setup, ending, {
			...outcome.result,
			paused: outcome.result.paused,
		});
	} else if (outcome.status === 'completed') {
		// The result is the last step's summary; every step's
		// own report is kept with the run.
		const last = outcome.result.outputs.at(-1);
		await ending.finish(
			'done',
			`${setup.definition_kind()} done`,
			last?.summary ?? '',
			null,
		);
	} else {
		const reason =
			outcome.status === 'failed'
				? outcome.error.message
				: outcome.status;

		await ending.finish(
			'failed',
			`${setup.definition_kind()} failed: ${reason}`,
			null,
			reason,
		);
	}
}

/**
 * A run without a workflow: submits its instructions to the root
 * conversation and finishes with the answer, or failed.
 */
export async function settle_plain(
	scope: RunScope,
	{ run }: RunSetup,
	{ finish }: RunEnding,
	root: Conversation,
	watch: Watch,
) {
	const { context, run_id } = scope;

	// The same request ID after a restart finds the same submission.
	const submission = await root.submit(
		{
			type: 'input',
			content: run.instructions,
			requestId: `run:${run_id}`,
		},
		context,
	);

	const settled = await submission.wait(context);
	await watch.stop();

	if (settled.status === 'done' && settled.type === 'input') {
		const page = await root.entries(
			{ minEntryId: settled.answer, maxEntryId: settled.answer },
			1,
			undefined,
			context,
		);

		const answer = page.items[0];
		await finish(
			'done',
			'done',
			answer ? answer_of(answer) : '',
			null,
		);
	} else {
		const reason =
			'reason' in settled ? String(settled.reason) : settled.status;

		await finish('failed', `failed: ${reason}`, null, reason);
	}
}
