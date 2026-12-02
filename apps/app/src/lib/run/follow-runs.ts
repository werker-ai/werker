import { workspace_activity } from '#lib/run/workspace-activity.js';
import type { RunSummary } from '@werkerai/domain';

/**
 * Calls `changed` with the workspace's runs, and the list before, each
 * time they change after the first list, through the tab's one activity
 * stream. Returns what stops it; give both to `onMount`.
 */
export function follow_runs(
	changed: (
		runs: readonly RunSummary[],
		before: readonly RunSummary[],
	) => void,
) {
	let seen: readonly RunSummary[] | undefined;

	return workspace_activity.subscribe(({ runs }) => {
		if (!runs || runs === seen) return;

		// The first list is the runs as they are now, not a change.
		if (seen) changed(runs, seen);
		seen = runs;
	});
}
