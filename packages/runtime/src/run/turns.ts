import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
	Conversation,
	EntryRecord,
} from '@earendil-works/pi-durable';
import type { RunClaim } from './claim.ts';
import { text_of } from './events.ts';
import type { RunEnding } from './finish.ts';
import type { RunScope } from './scope.ts';
import { settle_plain, settle_workflow } from './settle.ts';
import type { RunSetup } from './setup.ts';

/**
 * Records the root conversation's entries as run events, each once:
 * those it has already, then each as it arrives.
 */
async function watch_entries(scope: RunScope, root: Conversation) {
	const seen = new Set<EntryRecord['id']>();

	const show = (entries: readonly EntryRecord[]) => {
		for (const entry of entries) {
			if (seen.has(entry.id)) continue;
			seen.add(entry.id);
			const text = text_of(entry);

			if (text) scope.events.record(entry.kind, text);
		}
	};

	const watch = await root.watch(scope.context);
	show(watch.value.entries);
	watch.start(async (call) => {
		if (call.kind === 'value') show(call.value.entries);
	});

	return watch;
}

/**
 * Runs the run in its root conversation until it pauses for input or
 * finishes: as a workflow task, or as one submission when the run has
 * no workflow. From here on a stop can abort the run's durable tasks.
 */
export async function take_turns(
	scope: RunScope,
	claim: RunClaim,
	setup: RunSetup,
	ending: RunEnding,
) {
	const { context } = scope;
	const { run, harness } = setup;

	const root = await harness.root(context, {
		agent: {
			model: { provider: run.adapter, modelId: run.model_id },
		},
	});

	claim.aborts_with(async () => {
		await root.abort(BACKGROUND_CONTEXT);
	});

	// A workflow, a description to make one from, a team to write or a
	// starter change to propose: each runs as a task. Any other run
	// takes its turns in the root.
	const as_task =
		!!run.workflow ||
		run.generate ||
		run.team_setup ||
		run.starter_change;

	if (!as_task) setup.trace.runs_in(root.id);

	if (context.abortSignal?.aborted) {
		claim.abort_if_stopped();
		context.abortSignal.throwIfAborted();
	}

	const watch = await watch_entries(scope, root);

	if (as_task)
		await settle_workflow(scope, setup, ending, root, watch);
	else await settle_plain(scope, setup, ending, root, watch);
}
