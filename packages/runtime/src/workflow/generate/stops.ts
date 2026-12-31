import type { Context } from '@earendil-works/chord/context';
import type {
	Conversation,
	EntryRecord,
	SettledSubmissionRecord,
} from '@earendil-works/pi-durable';
import type { RunEventData } from '@werkerai/domain';
import {
	brief_text,
	questions_text,
	setup_text,
} from '@werkerai/rules';
import { needed_setup } from '../define/workflow.ts';
import { failure_reason } from '../failure.ts';
import { proposed_brief } from './propose-brief.ts';
import { asked_details } from './request-details.ts';
import { end_task, type TaskRun } from '../task.ts';
import type { WorkflowDependencies } from '../types.ts';

type Run = TaskRun<'generate'>;

/** How a creation line is published, and what the feed last said. */
type Lines = {
	segment: string;
	publish: (
		line: Extract<RunEventData, { type: 'creation' }>,
	) => void;
	feed: { last_said(): string | undefined };
};

/**
 * Nothing saved, and the generator asked the person its questions:
 * the run waits for the answers. False when it did not ask.
 */
async function paused_for_details(
	run: Run,
	{ segment, publish }: Lines,
	entries: readonly EntryRecord[],
) {
	const asked = asked_details(entries);

	if (!asked?.questions.length) return false;

	const needs = questions_text(asked.questions);

	publish({
		type: 'creation',
		line: `${segment}asked`,
		kind: 'asked',
		text: needs,
		done: true,
	});
	await end_task(run, {
		status: 'completed',
		result: {
			outputs: [],
			paused: {
				index: -1,
				needs,
				questions: asked.questions,
				kind: asked.kind,
			},
		},
	});

	return true;
}

/**
 * Nothing saved, and the generator proposed a brief: the run waits
 * for the person to approve it. False when it proposed none.
 */
async function paused_for_brief(
	run: Run,
	{ segment, publish }: Lines,
	entries: readonly EntryRecord[],
) {
	const brief = proposed_brief(entries);

	if (!brief) return false;

	const needs = brief_text(brief);

	publish({
		type: 'creation',
		line: `${segment}asked`,
		kind: 'brief',
		text: needs,
		done: true,
	});
	await end_task(run, {
		status: 'completed',
		result: { outputs: [], paused: { index: -1, needs, brief } },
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

export async function generation_failed(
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

/**
 * The endings with nothing saved: paused for answers, paused at a
 * brief, paused for setup, or failed with the reason.
 */
export async function nothing_defined(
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

	if (await paused_for_brief(run, lines, entries)) return;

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
