import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Harness } from '@earendil-works/pi-durable';
import type { Sandbox } from '@werkerai/connections';
import {
	finish_run,
	run_is_live,
	save_run_usage,
} from '@werkerai/db';
import { queue_scores_after_run } from '../scores/queue.ts';
import { record_totals_after_run } from '../loops/totals.ts';
import { usage_rows } from '../tools/usage.ts';
import type { RunClaim } from './claim.ts';
import { log } from './events.ts';
import { label_outcome } from './decisions/outcome.ts';
import type { RunScope } from './scope.ts';
import type { RunTools } from './setup/tools.ts';

/**
 * What a run holds that its end has to deal with. Each is set when it
 * is opened, so an end that comes early sees what exists by then.
 */
export type RunHeld = {
	/** The run's sandbox, once opened; null before, or without one. */
	sandbox: Sandbox | null;
	/**
	 * Records what the run has spent so far; does nothing until the
	 * harness is open. The total replaces what was recorded before, so
	 * it is safe to call at every stopping point. Spend is worth
	 * keeping but never worth failing a run over.
	 */
	save_usage: () => Promise<void>;
};

/** Ends the run as done or failed, with its last event. */
export type Finish = (
	status: 'done' | 'failed',
	message: string,
	result: string | null,
	error: string | null,
) => Promise<void>;

export type RunEnding = { held: RunHeld; finish: Finish };

/** How this claim of a run ends, and what it holds until then. */
export function run_ending(
	scope: RunScope,
	claim: RunClaim,
): RunEnding {
	const { db, workspace_id, run_id, run_attempts, context, events } =
		scope;

	const held: RunHeld = { sandbox: null, save_usage: async () => {} };

	// Final events are flushed before the status changes, so live views
	// that close on a final status do not miss them.
	const finish: Finish = async (status, message, result, error) => {
		// Confirm ownership before removing a sandbox another claim may use.
		await claim.keep();
		context.abortSignal?.throwIfAborted();
		events.record('status', message);
		await events.flushed();
		await held.save_usage();

		// The sandbox goes before the run is marked finished: if this
		// process dies first, the run is resumed (finding its work done)
		// and the sandbox is removed then, instead of being orphaned.
		if (held.sandbox) {
			await held.sandbox
				.destroy()
				.catch((cause: unknown) =>
					log(
						run_id,
						`sandbox cleanup failed: ${cause instanceof Error ? cause.message : String(cause)}`,
					),
				);
		}

		await finish_run(
			db,
			workspace_id,
			run_id,
			{
				status,
				result,
				error,
			},
			run_attempts,
		);

		// After the result is committed: neither the label, totals nor
		// scores fail or hold up a run. The label's call is spend on the
		// run, so it comes before the totals the metrics per piece of
		// work read.
		await label_outcome(db, scope.master_key, workspace_id, run_id);
		await record_totals_after_run(db, workspace_id, run_id);
		// Queuing is all that happens here; a worker judges later.
		await queue_scores_after_run(db, workspace_id, run_id);
	};

	return { held, finish };
}

/**
 * `RunHeld.save_usage` once the harness is open: writes the whole
 * run's spans (whatever no step's end wrote), then its spend, with
 * each bound capability's calls on the model in `tool_models`.
 */
export function usage_saver(
	scope: RunScope,
	harness: Pick<Harness, 'usage'>,
	save_spans: () => Promise<void>,
	{ tool_models }: Pick<RunTools, 'tool_models'>,
) {
	return async () => {
		// The whole run's spans too: whatever no step's end wrote.
		await save_spans();

		try {
			await save_run_usage(
				scope.db,
				scope.workspace_id,
				scope.run_id,
				usage_rows(
					await harness.usage(BACKGROUND_CONTEXT),
					tool_models,
				),
			);
		} catch (error) {
			log(scope.run_id, `usage write failed: ${String(error)}`);
		}
	};
}

/**
 * Removes the sandbox of a cancelled run, unless the run is still
 * live: never one now owned by another claim, or one intentionally
 * kept while waiting for input.
 */
async function remove_sandbox_unless_live(
	scope: RunScope,
	sandbox: Sandbox | null,
) {
	const { db, workspace_id, run_id } = scope;

	if (sandbox && !(await run_is_live(db, workspace_id, run_id))) {
		await sandbox
			.destroy()
			.catch((cause: unknown) =>
				log(run_id, `sandbox cleanup failed: ${String(cause)}`),
			);
	}
}

/**
 * What happens when executing the run threw. A cancelled run (stopped,
 * or claimed by another worker) is not finished here; anything else
 * fails it with the error's message.
 */
export async function end_after_error(
	scope: RunScope,
	ending: RunEnding,
	cause: unknown,
) {
	if (scope.context.abortSignal?.aborted) {
		await remove_sandbox_unless_live(scope, ending.held.sandbox);
	} else {
		const message =
			cause instanceof Error ? cause.message : String(cause);

		await ending.finish(
			'failed',
			`failed: ${message}`,
			null,
			message,
		);
	}
}
