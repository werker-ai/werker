import type { Context } from '@earendil-works/chord/context';
import {
	configure,
	type Conversation,
	type ConversationHandle,
	type ConversationId,
	type Extension,
} from '@earendil-works/pi-durable';
import type {
	PlanReport,
	RunEventData,
	WorkflowInput,
} from '@werkerai/domain';
import {
	may_ask,
	picks_instructions,
	shaping_tools,
	workflow_step_problems,
} from '@werkerai/rules';
import { creation_feed } from '../../creation-feed.ts';
import {
	ended_with_factory,
	type define_factory_tool,
} from '../define/factory.ts';
import type { define_workflow_tool } from '../define/workflow.ts';
import type { Phase, TaskRun } from '../task.ts';
import type { Shaped, WorkflowDependencies } from '../types.ts';
import {
	creation_prompt,
	generate_instructions,
	with_attachments,
} from './brief.ts';
import type { look_up_tool } from './look-up.ts';
import type { propose_brief_tool } from './propose-brief.ts';
import { request_details } from './request-details.ts';
import { paused_for_offers } from './saved-offers.ts';
import { generation_failed, nothing_defined } from './stops.ts';

type Run = TaskRun<'generate'>;

/** The generator's own tool and the extension that holds its tools. */
export type GenerateTools = {
	define_workflow: ReturnType<typeof define_workflow_tool>;
	define_factory: ReturnType<typeof define_factory_tool>;
	propose_brief: ReturnType<typeof propose_brief_tool>;
	look_up: ReturnType<typeof look_up_tool>;
	generate_extension: Extension;
};

/** A run queued without shaping plans at once. */
const unshaped: Shaped = { mode: 'start' };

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
/**
 * The saved agents the generator is shown: those whose roles may fit
 * the work, when the instance has that on (`fit_agents`), else all.
 */
async function shown_agents(
	{
		store,
		log,
		fit_agents,
	}: Pick<WorkflowDependencies, 'store' | 'log' | 'fit_agents'>,
	description: string,
) {
	const listed = await store.agents();

	if (!fit_agents || !description.trim()) return listed;

	const shown = await fit_agents(description, listed);

	if (shown.length !== listed.length)
		log(
			'agents-shown',
			`saved agents shown to the generator: ${shown.length} of ${listed.length}`,
		);

	return shown;
}

async function generation_conversation(
	{
		store,
		log,
		inspection,
		abilities,
		planning,
		factories,
		planner,
		lookups,
		fit_agents,
		shaped = unshaped,
	}: WorkflowDependencies,
	{ generate_extension, ...own }: GenerateTools,
	{ task, runtime, context }: Run,
): Promise<ConversationId> {
	let conversation_id = task.state.checkpoint.conversation;

	if (conversation_id) {
		log('step', 'generating work (resumed)', { type: 'generating' });

		return conversation_id;
	}

	// Read once, before the conversation exists: its brief is
	// then fixed for every replay.
	const saved_agents = await shown_agents(
		{ store, log, fit_agents },
		task.input.description ?? '',
	);

	// Its own tools for where shaping stands: while the work is shaped
	// with the person, nothing that saves; once it starts, nothing
	// that shows a brief.
	const offered = [
		own.define_workflow,
		own.define_factory,
		own.propose_brief,
		own.look_up,
		request_details,
	];

	const own_tools = shaping_tools(shaped.mode, {
		asks: may_ask(shaped.shaping),
		factories: !!factories,
		lookups: !!lookups,
	}).flatMap((name) => offered.filter((tool) => tool.name === name));

	await runtime.commit(async (tx) => {
		const created = await tx.createConversation({
			ownership: { kind: 'task', taskId: task.id },
		});

		// Its own tools and the generator's brief;
		// with something to look at, also Code Mode and the read-only
		// tools, and no other tool of their extensions. Planning
		// is where the reasoning goes: the generator thinks at a
		// high level, where its model can, so the steps it
		// defines can run without it.
		await configure(tx, created.id, {
			// The workspace's planning model, where one is set.
			...(planner && { model: planner }),
			thinkingLevel: 'high',
			extensions: inspection.tools.length
				? [...inspection.extensions, generate_extension]
				: [generate_extension],
			tools: [...inspection.tools, ...own_tools],
			instructions: generate_instructions(
				abilities,
				saved_agents,
				planning,
				inspection,
				{
					shaped,
					teams: !!factories,
					sources: lookups?.sources ?? [],
				},
			),
		});
		conversation_id = created.id;

		return {
			status: 'running',
			checkpoint: { phase: 'generate', conversation: created.id },
		};
	}, context);
	log('step', 'generating work', { type: 'generating' });

	// What the generator was told the person picked, word for word,
	// so the run's log shows how a mention or a command was passed on.
	const picked = picks_instructions(planning.picked).trim();

	if (picked) log('picked', picked);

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
 * Gives the generator the description, with what was attached, and
 * waits for its run to end.
 */
async function generator_run(
	handle: ConversationHandle,
	{ attachments }: Pick<WorkflowDependencies, 'attachments'>,
	{ task, context }: Run,
) {
	const prompt = creation_prompt(
		task.input.description ?? '',
		task.input.asked,
	);

	const submission = await handle.submit(
		{
			type: 'input',
			content: attachments
				? with_attachments(prompt, await attachments())
				: prompt,
			requestId: `${task.id}:generate`,
		},
		context,
	);

	return submission.wait(context);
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

		if (await paused_for_offers(dependencies, run)) return;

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

		const settled = await generator_run(handle, dependencies, run);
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
