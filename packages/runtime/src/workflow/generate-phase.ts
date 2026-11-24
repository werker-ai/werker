import type { Context } from '@earendil-works/chord';
import {
	configure,
	type Conversation,
	type ConversationHandle,
	type ConversationId,
	type EntryRecord,
	type Extension,
	type SettledSubmissionRecord,
} from '@earendil-works/pi-durable';
import type {
	PlanReport,
	RunEventData,
	WorkflowInput,
} from '@werkerai/domain';
import {
	questions_text,
	setup_text,
	workflow_step_problems,
} from '@werkerai/rules';
import { creation_feed } from '../creation-feed.ts';
import {
	ended_with_factory,
	type define_factory_tool,
} from './define-factory.ts';
import {
	needed_setup,
	type define_workflow_tool,
} from './define-workflow.ts';
import { failure_reason } from './failure.ts';
import {
	creation_prompt,
	generate_instructions,
} from './generate-brief.ts';
import { asked_details, request_details } from './request-details.ts';
import { end_task, type Phase, type TaskRun } from './task.ts';
import type { WorkflowDependencies } from './types.ts';

type Run = TaskRun<'generate'>;

/** The generator's own tool and the extension that holds its tools. */
export type GenerateTools = {
	define_workflow: ReturnType<typeof define_workflow_tool>;
	define_factory: ReturnType<typeof define_factory_tool>;
	generate_extension: Extension;
};

/** A plan in a line or two, for the run's log. */
export function plan_text(plan: PlanReport) {
	const waiting = plan.needs.filter((need) => !need.ready);

	return [
		plan.schedule
			? `schedule: every ${plan.schedule.every} (${plan.schedule.enabled ? 'on' : 'off until its needs are ready'})`
			: '',
		plan.needs.length
			? `needs: ${plan.needs.map((need) => need.ability).join(', ')}`
			: '',
		waiting.length
			? `not ready: ${waiting.map((need) => `${need.ability} (${need.missing})`).join(', ')}`
			: '',
		plan.unsupported.length
			? `not supported: ${plan.unsupported.map((part) => part.part).join(', ')}`
			: '',
	]
		.filter(Boolean)
		.join('; ');
}

/**
 * The generator's conversation: created with its brief and tools the
 * first time, and found in the checkpoint when the phase runs again.
 */
async function generation_conversation(
	{
		store,
		log,
		inspection,
		abilities,
		planning,
		factories,
		planner,
	}: WorkflowDependencies,
	{
		define_workflow,
		define_factory,
		generate_extension,
	}: GenerateTools,
	{ task, runtime, context }: Run,
): Promise<ConversationId> {
	let conversation_id = task.state.checkpoint.conversation;

	if (conversation_id) {
		log('step', 'generating work (resumed)', { type: 'generating' });

		return conversation_id;
	}

	// Read once, before the conversation exists: its brief is
	// then fixed for every replay.
	const saved_agents = await store.agents();
	await runtime.commit(async (tx) => {
		const created = await tx.createConversation({
			ownership: { kind: 'task', taskId: task.id },
		});

		// define_workflow, define_factory (where a factory can be
		// made), request_details and the generator's brief;
		// with something to look at, also Code Mode and the read-only
		// tools, and no other tool of their extensions. Planning
		// is where the reasoning goes: the generator thinks at a
		// high level, where its model can, so the steps it
		// defines can run without it.
		await configure(tx, created.id, {
			// The tenant's planning model, where one is set.
			...(planner && { model: planner }),
			thinkingLevel: 'high',
			extensions: inspection.tools.length
				? [...inspection.extensions, generate_extension]
				: [generate_extension],
			tools: [
				...inspection.tools,
				define_workflow,
				...(factories ? [define_factory] : []),
				request_details,
			],
			instructions: generate_instructions(
				abilities,
				saved_agents,
				planning,
				inspection,
				{ teams: !!factories },
			),
		});
		conversation_id = created.id;

		return {
			status: 'running',
			checkpoint: { phase: 'generate', conversation: created.id },
		};
	}, context);
	log('step', 'generating work', { type: 'generating' });

	return conversation_id!;
}

/**
 * How this segment's creation lines are published: what the generator
 * thinks, says and looks at, for the page that follows creation. Lines
 * are numbered within the segment, so a replay after a restart
 * publishes the same lines again.
 */
export function creation_lines_of(
	{ log, planning }: Pick<WorkflowDependencies, 'log' | 'planning'>,
	task: Pick<Run['task'], 'input'>,
) {
	const segment = `${task.input.segment ?? 0}.`;

	const publish = (
		line: Extract<RunEventData, { type: 'creation' }>,
	) => log('creation', `${line.kind}: ${line.text}`, line);

	const feed = creation_feed({
		prefix: segment,
		names: new Map(
			planning.connections.map((connection) => [
				connection.id,
				connection.name,
			]),
		),
		publish: (line) => publish({ type: 'creation', ...line }),
	});

	return { segment, publish, feed };
}

type Lines = ReturnType<typeof creation_lines_of>;

/** Feeds the lines from the generator's conversation as it changes. */
export async function follow(
	generator: Conversation,
	feed: Lines['feed'],
	context: Context,
) {
	const watch = await generator.watch(context);

	const shown = (view: typeof watch.value) => ({
		entries: view.entries,
		live: view.docs['pi.live'],
	});

	feed.update(shown(watch.value));
	watch.start(async (call) => {
		if (call.kind === 'value') feed.update(shown(call.value));
	});

	return watch;
}

/**
 * Nothing saved, and the generator asked for details only the person
 * can give: the run waits for them. False when it did not ask.
 */
async function paused_for_details(
	run: Run,
	{ segment, publish }: Lines,
	entries: readonly EntryRecord[],
) {
	const questions = asked_details(entries);

	if (!questions?.length) return false;

	const needs = questions_text(questions);

	publish({
		type: 'creation',
		line: `${segment}asked`,
		kind: 'asked',
		text: needs,
		done: true,
	});
	await end_task(run, {
		status: 'completed',
		result: { outputs: [], paused: { index: -1, needs, questions } },
	});

	return true;
}

/**
 * Nothing saved, because something the work needs is not set up: the
 * run waits for that, and creation then plans again. False when
 * nothing was lacking.
 */
async function paused_for_setup(
	run: Run,
	{ segment, publish }: Lines,
	entries: readonly EntryRecord[],
) {
	const setup = needed_setup(entries);

	if (!setup?.length) return false;

	const needs = setup_text(setup);

	publish({
		type: 'creation',
		line: `${segment}asked`,
		kind: 'setup',
		text: needs,
		done: true,
	});
	await end_task(run, {
		status: 'completed',
		result: { outputs: [], paused: { index: -1, needs, setup } },
	});

	return true;
}

/**
 * Why the generator's run ended with nothing defined: the model call's
 * failure, or what the generator answered instead.
 */
async function why_not_defined(
	{ answer_of }: WorkflowDependencies,
	generator: Conversation,
	{ segment, publish, feed }: Lines,
	settled: SettledSubmissionRecord,
	context: Context,
) {
	// The model call itself failed: say why.
	if (settled.status !== 'done' || settled.type !== 'input')
		return [failure_reason(settled)];

	// Without a workflow, the generator's answer says why.
	const page = await generator.entries(
		{ minEntryId: settled.answer, maxEntryId: settled.answer },
		1,
		undefined,
		context,
	);

	const said = page.items[0] ? answer_of(page.items[0]) : '';

	if (!said) return ['No workflow was defined.'];

	// Its last words become the reason, in place.
	publish({
		type: 'creation',
		line: feed.last_said() ?? `${segment}refused`,
		kind: 'refused',
		text: said,
		done: true,
	});

	return [said];
}

async function generation_failed(
	{ log }: WorkflowDependencies,
	run: Run,
	problems: readonly string[],
) {
	const reason = `Generation failed: ${problems.join(' ')}`;
	log('step', reason);
	await end_task(run, {
		status: 'failed',
		error: { message: reason },
		result: { outputs: [] },
	});
}

/** Gives the generator the description and waits for its run to end. */
async function generator_run(
	handle: ConversationHandle,
	{ task, context }: Run,
) {
	const submission = await handle.submit(
		{
			type: 'input',
			content: creation_prompt(
				task.input.description ?? '',
				task.input.asked,
			),
			requestId: `${task.id}:generate`,
		},
		context,
	);

	return submission.wait(context);
}

/**
 * The endings with nothing saved: paused for details, paused for
 * setup, or failed with the reason.
 */
async function nothing_defined(
	dependencies: WorkflowDependencies,
	{
		run,
		lines,
		generator,
	}: { run: Run; lines: Lines; generator: Conversation },
	settled: SettledSubmissionRecord,
	entries: readonly EntryRecord[],
) {
	if (await paused_for_details(run, lines, entries)) return;

	if (await paused_for_setup(run, lines, entries)) return;

	await generation_failed(
		dependencies,
		run,
		await why_not_defined(
			dependencies,
			generator,
			lines,
			settled,
			run.context,
		),
	);
}

/** Logs what was generated: its agents, its steps and its plan. */
async function log_generated(
	{ log, store }: WorkflowDependencies,
	workflow: WorkflowInput,
) {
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
		{
			type: 'generated',
			steps: workflow.steps.map((s) => ({
				name: s.name,
				instructions: s.instructions,
			})),
		},
	);
	const planned = await store.plan();

	if (planned) {
		log('plan', plan_text(planned.plan), {
			type: 'plan',
			plan: planned.plan,
			saved: planned.saved,
		});
	}
}

/**
 * The task's first phase when it was given a description: a generator
 * conversation turns it into saved steps. It ends by moving on to the
 * first step, by pausing for details or for setup, or by failing.
 */
export function generate_phase(
	dependencies: WorkflowDependencies,
	tools: GenerateTools,
): Phase<'generate'> {
	const { harness, spans, store } = dependencies;

	return async (task, runtime, context) => {
		const run = { task, runtime, context };

		const conversation_id = await generation_conversation(
			dependencies,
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
			throw new Error('Generation conversation missing');

		const lines = creation_lines_of(dependencies, task);
		const watch = await follow(generator, lines.feed, context);

		const settled = await generator_run(handle, run);
		await watch.stop();
		await spans?.ended(conversation_id);

		// The whole conversation, so nothing a throttle held back
		// or a restart skipped is left out.
		const said_so_far = await generator.entries(
			{ order: 'ascending' },
			200,
			undefined,
			context,
		);

		lines.feed.finish({ entries: said_so_far.items });

		const workflow = await store.load();

		if (!workflow) {
			// The work is a team's: its factory is made, and its page
			// takes over from here.
			if (await ended_with_factory(dependencies, run)) return;

			await nothing_defined(
				dependencies,
				{ run, lines, generator },
				settled,
				said_so_far.items,
			);

			return;
		}

		const problems = workflow_step_problems(workflow.steps);

		if (problems.length) {
			await generation_failed(dependencies, run, problems);

			return;
		}

		await log_generated(dependencies, workflow);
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
	};
}
