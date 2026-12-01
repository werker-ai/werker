import {
	BACKGROUND_CONTEXT,
	withCancel,
} from '@earendil-works/chord/context';
import {
	renew_run_lease,
	run_is_live,
	type ClaimedRun,
	type Db,
} from '@werkerai/db';
import { log } from './events.ts';

/** How long a claim holds a run without being renewed. */
export const lease = '30 seconds';

/** How often a worker renews the lease of a run it is executing. */
export const lease_renew_ms = 10_000;

/**
 * One worker's hold on a claimed run. `keep` renews the lease; when
 * the lease is gone, or cannot be renewed, `context` is cancelled so
 * this worker stops. The state that decides how it stops is private
 * here:
 *
 * - the user stopped the run: its durable tasks are aborted too;
 * - another worker claimed it, or the database failed: this worker
 *   alone stops, and the durable tasks are left for the next claim.
 */
export function run_claim(db: Db, claimed: ClaimedRun) {
	const {
		run_id,
		run_workspace_id: workspace_id,
		run_attempts,
	} = claimed;

	const execution = withCancel(BACKGROUND_CONTEXT);
	let abort_task: (() => Promise<void>) | undefined;
	let stopping: Promise<void> | undefined;
	// Only a stopped run aborts its durable tasks. A lost lease or a
	// database error stops this worker alone, so a later claim resumes.
	let stopped_by_user = false;
	let refresh_git_grants: () => Promise<void> = async () => {};

	const abort_durably = () => {
		stopping ??= abort_task?.().catch((cause: unknown) =>
			log(run_id, `abort failed: ${String(cause)}`),
		);
	};

	const stop_execution = (durable: boolean) => {
		execution.cancel(
			new Error('Run stopped or claimed by another worker'),
		);

		if (!durable) return;
		stopped_by_user = true;
		abort_durably();
	};

	const keep = async () => {
		try {
			if (
				!(await renew_run_lease(
					db,
					workspace_id,
					run_id,
					lease,
					run_attempts,
				))
			) {
				// Not live: stopped. Live: another attempt owns it now.
				stop_execution(
					!(await run_is_live(db, workspace_id, run_id)),
				);

				return;
			}

			await refresh_git_grants().catch(() =>
				log(
					run_id,
					'Git grant refresh failed; existing Git grants will expire.',
				),
			);
		} catch (error) {
			log(run_id, `lease renewal failed: ${String(error)}`);
			// Stop locally without failing the durable run: it can be
			// reclaimed after the lease expires when the database returns.
			stop_execution(false);
		}
	};

	return {
		/** Cancelled when the run is stopped or the claim is lost. */
		context: execution.context,
		/** Renews the lease, or stops this worker when it cannot. */
		keep,
		/** How the run's durable tasks are aborted, once they exist. */
		aborts_with(task: () => Promise<void>) {
			abort_task = task;
		},
		/** What else each renewal does: refreshing the sandbox's Git grants. */
		renews_with(refresh: () => Promise<void>) {
			refresh_git_grants = refresh;
		},
		/**
		 * Aborts the durable tasks when the user stopped the run before
		 * `aborts_with` was called. Does nothing for a lost claim.
		 */
		abort_if_stopped() {
			if (stopped_by_user) abort_durably();
		},
		/** The abort under way, to wait for before closing; else undefined. */
		stopping: () => stopping,
	};
}

export type RunClaim = ReturnType<typeof run_claim>;
