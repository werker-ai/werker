import { live_events } from '#lib/live-events.js';
import type { DecisionRun, RunSummary } from '@werkerai/domain';

export type WorkspaceActivity = {
	/** The workspace's latest runs (up to 50). */
	runs: readonly RunSummary[];
	/** Every run waiting for the person. */
	decisions: readonly DecisionRun[];
};

/**
 * The workspace's runs and decisions, live, on one connection per
 * browser tab (`routes/(app)/runs/activity`). Everything that follows
 * runs subscribes to this one store, so a tab never holds more than
 * this connection for them: a browser allows six per host.
 */
export const workspace_activity = live_events<WorkspaceActivity>(
	'/runs/activity',
	['runs', 'decisions'],
);
