import { watch_runs } from '#lib/remote/runs.remote.js';

/**
 * Calls `changed` when the workspace's runs change, through the stream
 * every page already holds. Returns what stops it; give both to
 * `onMount`.
 */
export function follow_runs(changed: () => void) {
	const changes = watch_runs()[Symbol.asyncIterator]();

	void (async () => {
		try {
			// The first value is the runs as they are now, not a change.
			let first = true;

			for (;;) {
				const next = await changes.next();

				if (next.done) return;

				if (!first) changed();
				first = false;
			}
		} catch {
			// The stream failed for good; the page keeps what it has.
		}
	})();

	return () => void changes.return?.(undefined);
}
