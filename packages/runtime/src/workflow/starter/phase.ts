import {
	configure,
	type ConversationId,
	type Extension,
} from '@earendil-works/pi-durable';
import { creation_lines_of, follow } from '../generate-phase.ts';
import { end_task, type Phase, type TaskRun } from '../task.ts';
import { why_not_written } from '../team-phase.ts';
import type {
	StarterChangeRun,
	WorkflowDependencies,
} from '../types.ts';
import { starter_instructions, starter_prompt } from './brief.ts';
import type { propose_starter_change_tool } from './propose.ts';

type Run = TaskRun<'starter'>;

/** The starter change generator's tool and the extension that holds it. */
export type StarterTools = {
	propose_starter_change: ReturnType<
		typeof propose_starter_change_tool
	>;
	generate_extension: Extension;
};

/**
 * The generator's conversation: created with its brief and its one
 * tool the first time, and found in the checkpoint when the phase
 * runs again.
 */
async function starter_conversation(
	{ log }: WorkflowDependencies,
	starter: StarterChangeRun,
	{ propose_starter_change, generate_extension }: StarterTools,
	{ task, runtime, context }: Run,
): Promise<ConversationId> {
	let conversation_id = task.state.checkpoint.conversation;

	if (conversation_id) {
		log('step', 'changing the starter (resumed)', {
			type: 'generating',
		});

		return conversation_id;
	}

	// Read once, before the conversation exists: its brief is then
	// fixed for every replay.
	const instructions = starter_instructions(await starter.context());

	await runtime.commit(async (tx) => {
		const created = await tx.createConversation({
			ownership: { kind: 'task', taskId: task.id },
		});

		// propose_starter_change and nothing else: proposing a team
		// needs no tools to look or act with.
		await configure(tx, created.id, {
			thinkingLevel: 'high',
			extensions: [generate_extension],
			tools: [propose_starter_change],
			instructions,
		});
		conversation_id = created.id;

		return {
			status: 'running',
			checkpoint: { phase: 'starter', conversation: created.id },
		};
	}, context);
	log('step', 'changing the starter', { type: 'generating' });

	return conversation_id!;
}

/** Ends the task with the proposal as its result. */
function proposed(run: Run, summary: string) {
	return end_task(run, {
		status: 'completed',
		result: {
			outputs: [{ name: 'Starter change', summary, files: [] }],
		},
	});
}

/** Ends the task failed: nothing was proposed. */
async function not_proposed(
	{ log }: WorkflowDependencies,
	starter: StarterChangeRun | undefined,
	run: Run,
	why: string,
) {
	const reason = `No change to the starter was proposed: ${why}`;

	log('step', reason);
	starter?.failed(why);
	await end_task(run, {
		status: 'failed',
		error: { message: reason },
		result: { outputs: [] },
	});
}

/**
 * Asks the generator for the proposal and publishes what it says as
 * it goes, as creation does, for the starter's page. Gives how to
 * read why nothing was proposed, for when nothing was.
 */
async function ask_generator(
	dependencies: WorkflowDependencies,
	starter: StarterChangeRun,
	conversation_id: ConversationId,
	{ task, runtime, context }: Run,
) {
	const { harness, spans } = dependencies;

	spans?.conversation(conversation_id, { kind: 'generation' });

	const handle = await runtime.conversation(conversation_id, context);

	const generator = await harness().conversation(
		conversation_id,
		context,
	);

	if (!handle || !generator)
		throw new Error('Starter change conversation missing');

	const lines = creation_lines_of(dependencies, task);
	const watch = await follow(generator, lines.feed, context);

	const submission = await handle.submit(
		{
			type: 'input',
			content: starter_prompt(await starter.context()),
			requestId: `${task.id}:starter`,
		},
		context,
	);

	const settled = await submission.wait(context);

	await watch.stop();
	await spans?.ended(conversation_id);

	const said = await generator.entries(
		{ order: 'ascending' },
		200,
		undefined,
		context,
	);

	lines.feed.finish({ entries: said.items });

	return () =>
		why_not_written(
			dependencies,
			generator,
			settled,
			context,
			'No change was proposed.',
		);
}

/**
 * The task's only phase when the run changes a starter by asking: a
 * generator conversation reads the request and the starter and
 * proposes the starter as it would be after, with
 * propose_starter_change. It ends done with the proposal as the
 * result, or failed with nothing proposed. The starter itself is
 * changed only when the person applies the proposal.
 */
export function starter_phase(
	dependencies: WorkflowDependencies,
	tools: StarterTools,
): Phase<'starter'> {
	const { starter } = dependencies;

	return async (task, runtime, context) => {
		const run = { task, runtime, context };

		if (!starter) {
			await not_proposed(dependencies, starter, run, 'no starter.');

			return;
		}

		// Proposed by an earlier attempt of this run: nothing more to do.
		const already = await starter.saved();

		if (already) {
			await proposed(run, already);

			return;
		}

		const conversation_id = await starter_conversation(
			dependencies,
			starter,
			tools,
			run,
		);

		const why = await ask_generator(
			dependencies,
			starter,
			conversation_id,
			run,
		);

		const summary = await starter.saved();

		if (summary) await proposed(run, summary);
		else await not_proposed(dependencies, starter, run, await why());
	};
}
