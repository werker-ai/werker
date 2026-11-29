/**
 * What a run came to once it stopped: it gave what was asked, handed
 * the work to other members, stayed quiet, was stopped by something it
 * needed, or failed. Null while it runs, and when neither code nor the
 * classifier could settle it.
 */
export const run_outcome_labels = [
	'answered',
	'delegated',
	'quiet',
	'blocked',
	'failed',
] as const;

export type RunOutcomeLabel = (typeof run_outcome_labels)[number];
