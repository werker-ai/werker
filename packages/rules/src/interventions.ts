import type { RunInterventions } from '@werkerai/domain';

/** How many times a person stepped in: answers, stops and reruns. */
export const intervention_count = (interventions: RunInterventions) =>
	interventions.answers + interventions.stops + interventions.reruns;

/**
 * Interventions per run, to one decimal place; null with no runs, so
 * a table shows a dash and not 0.
 */
export function interventions_per_run(
	interventions: number,
	runs: number,
) {
	return runs > 0
		? Math.round((interventions / runs) * 10) / 10
		: null;
}
