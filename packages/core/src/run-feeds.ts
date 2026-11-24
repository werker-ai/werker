import {
	list_decisions as db_list_decisions,
	list_runs as db_list_runs,
	run_events_channel,
	run_spans_channel,
	tenant_runs_channel,
} from '@werkerai/db';
import type { Database } from './database.ts';
import { SharedFeed } from './shared-feed.ts';
import { wakes } from './wakes.ts';

const decision_feeds = new WeakMap<
	Database,
	SharedFeed<Awaited<ReturnType<typeof db_list_decisions>>>
>();

export function follow_decisions(
	db: Database,
	tenant_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let feed = decision_feeds.get(db);

	if (!feed) decision_feeds.set(db, (feed = new SharedFeed()));

	return feed.follow(
		tenant_id,
		async function* (signal) {
			let last: string | undefined;

			for await (const _ of wakes(
				(wake) =>
					db.listen(tenant_runs_channel, (payload) => {
						if (payload === undefined || payload === tenant_id)
							wake();
					}),
				{ signal, fallback_ms: options.fallback_ms },
			)) {
				const decisions = await db_list_decisions(db, tenant_id);
				const snapshot = JSON.stringify(decisions);

				if (snapshot !== last) {
					last = snapshot;
					yield decisions;
				}
			}
		},
		options.signal,
	);
}

/**
 * Calls `wake` when the run publishes an event or changes status, and
 * after a reconnect (when notifications may have been missed).
 */
export function watch_run(
	db: Database,
	run_id: string,
	wake: () => void,
) {
	return db.listen(run_events_channel, (payload) => {
		if (payload === undefined || payload === run_id) wake();
	});
}

/**
 * Calls `wake` when the run's trace is written again (as a step's
 * turns end, and when the run stops), and after a reconnect.
 */
export function watch_run_trace(
	db: Database,
	run_id: string,
	wake: () => void,
) {
	return db.listen(run_spans_channel, (payload) => {
		if (payload === undefined || payload === run_id) wake();
	});
}

/**
 * A tenant's latest runs, read again each time one of them changes: a
 * run is queued, changes status, gets its agent or workflow, or
 * finishes a step. A notification only wakes the read; every list
 * comes from a query under the tenant's row-level security, and is
 * sent only when it differs from the last. Ends when `signal` aborts.
 */
async function* read_runs_on_change(
	db: Database,
	tenant_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number },
) {
	let last: string | undefined;

	const changes = wakes(
		(wake) =>
			db.listen(tenant_runs_channel, (payload) => {
				if (payload === undefined || payload === tenant_id) wake();
			}),
		options,
	);

	for await (const _ of changes) {
		const runs = await db_list_runs(db, tenant_id);
		// A fallback wake, or a change outside the latest 50.
		const snapshot = JSON.stringify(runs);

		if (snapshot === last) continue;
		last = snapshot;
		yield runs;
	}
}

// One read per tenant and change for each database connection, however
// many open pages follow that tenant.
const run_feeds = new WeakMap<
	Database,
	SharedFeed<Awaited<ReturnType<typeof db_list_runs>>>
>();

/**
 * The tenant's latest runs, again each time one of them changes. Every
 * caller following the same tenant shares one listener and one read
 * per change. Ends when `signal` aborts.
 */
export function follow_runs(
	db: Database,
	tenant_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let feed = run_feeds.get(db);

	if (!feed) run_feeds.set(db, (feed = new SharedFeed()));

	return feed.follow(
		tenant_id,
		(signal) =>
			read_runs_on_change(db, tenant_id, {
				signal,
				fallback_ms: options.fallback_ms,
			}),
		options.signal,
	);
}
