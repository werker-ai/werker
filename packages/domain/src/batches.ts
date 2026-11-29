import type { RunStatus } from './runs.ts';

/** One thing a for_each step runs for, as the step before it lists it. */
export type BatchItem = {
	/** Run once per workflow, ever: e.g. `owner/repo#12@<head sha>`. */
	readonly key: string;
	readonly label: string;
	/** What the job is given about its item: untrusted data. */
	readonly input: string;
};

/** One job of a run's batch, as its board shows it. */
export type BatchJob = {
	readonly run_id: string;
	readonly key: string;
	readonly label: string;
	readonly status: RunStatus;
	/** Its result, or why it failed. */
	readonly result: string | null;
	/** What it waits for, while it is `needs_input`. */
	readonly needs: string | null;
};
