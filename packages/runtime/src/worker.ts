import {
	claim_next_run,
	delete_old_page_views,
	read_instance_settings,
	runs_cancelled_channel,
	runs_queued_channel,
	sweep_finished_durable_state,
	type Db,
} from '@werkerai/db';
import { mkdirSync } from 'node:fs';
import { start_connection_checks } from './loops/connection-check.ts';
import { start_dictation_grants } from './loops/dictation.ts';
import { start_emails } from './loops/email.ts';
import { start_model_checks } from './loops/model-check.ts';
import { start_project_removals } from './loops/project-removals.ts';
import { start_retention } from './loops/retention.ts';
import { start_totals } from './loops/totals.ts';
import { start_previews } from './preview/loop.ts';
import { lease } from './run/claim.ts';
import { log } from './run/events.ts';
import { execute } from './run/execute.ts';
import {
	check_sandbox_host,
	sweep_sandboxes,
} from './sandbox/host.ts';
import { probe_sandbox_images } from './sandbox/probe.ts';
import { start_scoring } from './scores/loop.ts';

const fallback_poll_ms = 30_000;

/** How often a worker looks for sandboxes and durable state left behind. */
const sweep_ms = 10 * 60_000;

/** How often a worker checks the sandbox host's size. */
const host_check_ms = 30_000;

/** How often a worker looks for sandbox images due a probe. */
const image_probe_ms = 15_000;

/** How often a worker deletes page views past their retention. */
const prune_page_views_ms = 6 * 60 * 60_000;

/** Page views (visitor analytics) are kept this many days. */
const page_view_retention_days = 400;

/** Deletes old page views; a failure is logged and tried next time. */
function prune_page_views(db: Db) {
	void delete_old_page_views(db, page_view_retention_days).catch(
		(cause: unknown) =>
			console.error(
				`page view cleanup failed: ${cause instanceof Error ? cause.message : String(cause)}`,
			),
	);
}

/**
 * Deletes the durable state of finished runs whose worker stopped
 * before deleting it; a failure is logged and tried next time.
 */
function sweep_durable_state(db: Db) {
	void sweep_finished_durable_state(db).catch((cause: unknown) =>
		console.error(
			`durable state sweep failed: ${cause instanceof Error ? cause.message : String(cause)}`,
		),
	);
}

export type WorkerOptions = {
	/** Directory every project's files and history are kept under. */
	projects_dir: string;
	/** The install's master key, to open connection secrets. */
	master_key: Buffer;
	/**
	 * Runs this worker executes at once, overriding the instance's
	 * `worker_concurrency` setting on this machine; null to use it.
	 */
	concurrency: number | null;
};

/**
 * The claim loop: fills the free slots with claimed runs, each
 * executed without being awaited. Called again while it is filling,
 * it goes round once more instead of running twice; a finished run
 * calls it again.
 */
function claim_loop(db: Db, options: WorkerOptions) {
	let active = 0;
	let filling = false;
	let again = false;

	const drain = async () => {
		if (filling) {
			again = true;

			return;
		}

		filling = true;

		try {
			do {
				again = false;

				const slots =
					options.concurrency ??
					(await read_instance_settings(db)).worker_concurrency;

				while (active < slots) {
					const claimed = await claim_next_run(db, lease);

					if (!claimed) break;
					active++;
					void execute(db, options, claimed)
						.catch((cause: unknown) => {
							log(
								claimed.run_id,
								`execution cleanup failed: ${String(cause)}`,
							);
						})
						.finally(() => {
							active--;
							void drain();
						});
				}
			} while (again);
		} catch (error) {
			console.error(
				`claim failed: ${error instanceof Error ? error.message : String(error)}`,
			);
		} finally {
			filling = false;
		}
	};

	return drain;
}

/**
 * What a worker does on a timer beside running runs, each once now
 * and then at its interval: sweeping leftover sandboxes and durable state, checking the
 * sandbox host, probing sandbox images that are due, and deleting old
 * page views. Returns how to stop.
 */
function start_upkeep(db: Db, master_key: Buffer) {
	const sweep = setInterval(() => {
		void sweep_sandboxes(db, master_key);
		sweep_durable_state(db);
	}, sweep_ms);

	void sweep_sandboxes(db, master_key);
	sweep_durable_state(db);

	const host_check = () =>
		void check_sandbox_host(db, master_key).catch((cause: unknown) =>
			console.error(
				`sandbox host check failed: ${cause instanceof Error ? cause.message : String(cause)}`,
			),
		);

	const host_checks = setInterval(host_check, host_check_ms);
	host_check();

	// One round of probes at a time: a round that outlasts the
	// interval is not joined by another.
	let probing = false;

	const image_probe = () => {
		if (probing) return;
		probing = true;
		void probe_sandbox_images(db, master_key)
			.catch((cause: unknown) =>
				console.error(
					`sandbox image probe failed: ${cause instanceof Error ? cause.message : String(cause)}`,
				),
			)
			.finally(() => {
				probing = false;
			});
	};

	const image_probes = setInterval(image_probe, image_probe_ms);
	image_probe();

	const page_view_prunes = setInterval(
		() => prune_page_views(db),
		prune_page_views_ms,
	);

	prune_page_views(db);

	return () => {
		clearInterval(sweep);
		clearInterval(host_checks);
		clearInterval(image_probes);
		clearInterval(page_view_prunes);
	};
}

/**
 * Claims and runs up to `concurrency` runs at once: woken by the
 * queue's notification, when a run finishes, and by a slow fallback
 * poll in case a notification is missed. The claim skips workspaces at
 * their running-runs cap, so one workspace cannot take every slot.
 */
export async function start_worker(db: Db, options: WorkerOptions) {
	if (
		options.concurrency !== null &&
		(!Number.isInteger(options.concurrency) ||
			options.concurrency < 1)
	) {
		throw new Error(
			'Worker concurrency must be a whole number above 0',
		);
	}

	mkdirSync(options.projects_dir, { recursive: true });
	const drain = claim_loop(db, options);
	await db.listen(runs_queued_channel, () => void drain());

	const unlisten_cancelled = await db.listen(
		runs_cancelled_channel,
		() => {
			void sweep_sandboxes(db, options.master_key);
		},
	);

	console.log(
		`worker listening on ${runs_queued_channel} (${options.concurrency ?? 'instance setting'} at once)`,
	);
	const poll = setInterval(() => void drain(), fallback_poll_ms);
	const stop_upkeep = start_upkeep(db, options.master_key);

	const stop_model_checks = await start_model_checks(
		db,
		options.master_key,
	);

	const stop_connection_checks = await start_connection_checks(
		db,
		options.master_key,
	);

	const stop_dictation_grants = await start_dictation_grants(
		db,
		options.master_key,
	);

	const stop_emails = await start_emails(db, options.master_key);

	const stop_previews = await start_previews({
		db,
		master_key: options.master_key,
		projects_dir: options.projects_dir,
	});

	const stop_project_removals = await start_project_removals(
		db,
		options.projects_dir,
	);

	const stop_scoring = await start_scoring(db, options.master_key);
	const stop_totals = start_totals(db);
	const stop_retention = start_retention(db);

	// Anything queued before this process started.
	await drain();

	return {
		async stop() {
			unlisten_cancelled();
			clearInterval(poll);
			stop_upkeep();
			stop_model_checks();
			stop_connection_checks();
			stop_dictation_grants();
			stop_emails();
			stop_previews();
			stop_project_removals();
			stop_scoring();
			stop_totals();
			stop_retention();
		},
	};
}
