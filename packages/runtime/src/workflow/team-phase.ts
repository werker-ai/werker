import type { Context } from '@earendil-works/chord';
import {
	configure,
	type Conversation,
	type ConversationId,
	type Extension,
	type SettledSubmissionRecord,
} from '@earendil-works/pi-durable';
import type { define_team_tool } from './define-team.ts';
import { failure_reason } from './failure.ts';
import { creation_lines_of, follow } from './generate-phase.ts';
import { end_task, type Phase, type TaskRun } from './task.ts';
import { team_instructions, team_prompt } from './team-brief.ts';
import type { TeamSetup, WorkflowDependencies } from './types.ts';

type Run = TaskRun<'team'>;

/** The team generator's tool and the extension that holds it. */
export type TeamTools = {
	define_team: ReturnType<typeof define_team_tool>;
	generate_extension: Extension;
};

/**
 * The team generator's conversation: created with its brief and its
 * one tool the first time, and found in the checkpoint when the phase
 * runs again.
 */
async function team_conversation(
	{ log }: WorkflowDependencies,
	team: TeamSetup,
	{ define_team, generate_extension }: TeamTools,
	{ task, runtime, context }: Run,
): Promise<ConversationId> {
	let conversation_id = task.state.checkpoint.conversation;

	if (conversation_id) {
		log('step', 'setting up the team (resumed)', {
			type: 'generating',
		});

		return conversation_id;
	}

	// Read once, before the conversation exists: its brief is then
	// fixed for every replay.
	const instructions = team_instructions(
		await team.context(),
		team.images,
	);

	await runtime.commit(async (tx) => {
		const created = await tx.createConversation({
			ownership: { kind: 'task', taskId: task.id },
		});

		// define_team and nothing else: writing a team needs no
		// tools to look or act with.
		await configure(tx, created.id, {
			thinkingLevel: 'high',
			extensions: [generate_extension],
			tools: [define_team],
			instructions,
		});
		conversation_id = created.id;

		return {
			status: 'running',
			checkpoint: { phase: 'team', conversation: created.id },
		};
	}, context);
	log('step', 'setting up the team', { type: 'generating' });

	return conversation_id!;
}

/**
 * Why the generator's run ended with nothing written: the model call's
 * failure, or what the generator answered instead (`nothing` when it
 * said nothing).
 */
export async function why_not_written(
	{ answer_of }: Pick<WorkflowDependencies, 'answer_of'>,
	generator: Conversation,
	settled: SettledSubmissionRecord,
	context: Context,
	nothing = 'No team was written.',
) {
	if (settled.status !== 'done' || settled.type !== 'input')
		return failure_reason(settled);

	const page = await generator.entries(
		{ minEntryId: settled.answer, maxEntryId: settled.answer },
		1,
		undefined,
		context,
	);

	const said = page.items[0] ? answer_of(page.items[0]) : '';

	return said || nothing;
}

/** Ends the task with the team as written: the run's result. */
function team_written(run: Run, summary: string) {
	return end_task(run, {
		status: 'completed',
		result: { outputs: [{ name: 'Team', summary, files: [] }] },
	});
}

/** Ends the task failed: the factory keeps the team it had. */
async function setup_failed(
	{ log }: WorkflowDependencies,
	team: TeamSetup | undefined,
	run: Run,
	why: string,
) {
	const reason = `The team was not set up: ${why}`;

	log('step', reason);
	team?.failed(why);
	await end_task(run, {
		status: 'failed',
		error: { message: reason },
		result: { outputs: [] },
	});
}

/**
 * The task's only phase when the run sets up a factory's team: a
 * generator conversation reads the brief and writes the members with
 * define_team. It ends done with the team as the result, or failed
 * with the factory's members as they were.
 */
export function team_phase(
	dependencies: WorkflowDependencies,
	tools: TeamTools,
): Phase<'team'> {
	const { harness, spans, team } = dependencies;

	return async (task, runtime, context) => {
		const run = { task, runtime, context };

		if (!team) {
			await setup_failed(
				dependencies,
				team,
				run,
				'no team to set up.',
			);

			return;
		}

		// Written by an earlier attempt of this run: nothing more to do.
		const already = await team.saved();

		if (already) {
			await team_written(run, already);

			return;
		}

		const conversation_id = await team_conversation(
			dependencies,
			team,
			tools,
			run,
		);

		spans?.conversation(conversation_id, { kind: 'generation' });

		const handle = await runtime.conversation(
			conversation_id,
			context,
		);

		const generator = await harness().conversation(
			conversation_id,
			context,
		);

		if (!handle || !generator)
			throw new Error('Team conversation missing');

		// The same lines creation publishes, for the factory's page.
		const lines = creation_lines_of(dependencies, task);
		const watch = await follow(generator, lines.feed, context);

		const submission = await handle.submit(
			{
				type: 'input',
				content: team_prompt(await team.context()),
				requestId: `${task.id}:team`,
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

		const summary = await team.saved();

		if (summary) await team_written(run, summary);
		else
			await setup_failed(
				dependencies,
				team,
				run,
				await why_not_written(
					dependencies,
					generator,
					settled,
					context,
				),
			);
	};
}
