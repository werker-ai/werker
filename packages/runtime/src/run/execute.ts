import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
	runs_cancelled_channel,
	type ClaimedRun,
	type Db,
} from '@werkerai/db';
import { factory_quiet_reply } from '@werkerai/domain';
import { lease_renew_ms, run_claim } from './claim.ts';
import { recorder } from './events.ts';
import { end_after_error, run_ending } from './finish.ts';
import { listen_gate } from './decisions/listen-gate.ts';
import type { RunScope } from './scope.ts';
import { set_up_run } from './setup/setup.ts';
import { take_turns } from './turns.ts';

/** Where a worker keeps runs' files, and the key that opens their secrets. */
export type ExecuteOptions = {
	/** Directory for each run's durable storage file. */
	runs_dir: string;
	/** Directory every project's files and history are kept under. */
	projects_dir: string;
	/** The install's master key, to open connection secrets. */
	master_key: Buffer;
};

/**
 * Runs one claimed run until it finishes, pauses for input, is
 * stopped, or this worker loses its claim. The lease is renewed
 * throughout; a stop notification renews at once, which is how a
 * stopped run is noticed.
 */
export async function execute(
	db: Db,
	options: ExecuteOptions,
	claimed: ClaimedRun,
) {
	const {
		run_id,
		run_workspace_id: workspace_id,
		run_attempts,
	} = claimed;

	const claim = run_claim(db, claimed);

	const scope: RunScope = {
		db,
		master_key: options.master_key,
		runs_dir: options.runs_dir,
		projects_dir: options.projects_dir,
		workspace_id,
		run_id,
		run_attempts,
		context: claim.context,
		events: recorder(db, workspace_id, run_id),
	};

	let unlisten = () => {};

	scope.events.record('status', `claimed (attempt ${run_attempts})`);
	const ending = run_ending(scope, claim);
	const renew = setInterval(() => void claim.keep(), lease_renew_ms);

	try {
		unlisten = await db.listen(runs_cancelled_channel, (payload) => {
			if (payload === undefined || payload === run_id)
				void claim.keep();
		});
		await claim.keep();
		scope.context.abortSignal?.throwIfAborted();

		// A listening turn on a message clearly not its member's ends
		// quiet before a sandbox or model is set up.
		const gate = await listen_gate(scope);

		if (gate?.skip) {
			await ending.finish(
				'done',
				`skipped reading along: not this member's (${Math.round(gate.about_member * 100)}%)`,
				factory_quiet_reply,
				null,
			);

			return;
		}

		const setup = await set_up_run(scope, claim, ending.held);

		try {
			await take_turns(scope, claim, setup, ending);
		} finally {
			setup.trace.stop();
			await claim.stopping();
			// A stopped or interrupted run spent something too.
			await ending.held.save_usage();
			await setup.harness.close(BACKGROUND_CONTEXT);
		}
	} catch (error) {
		await end_after_error(scope, ending, error);
	} finally {
		unlisten();
		clearInterval(renew);
		await scope.events.flushed();
	}
}
