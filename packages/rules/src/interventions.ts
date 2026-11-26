import type { RunInterventions } from '@werkerai/domain';

/** How many times a person stepped in: answers, stops and reruns. */
export const intervention_count = (interventions: RunInterventions) =>
	interventions.answers + interventions.stops + interventions.reruns;
