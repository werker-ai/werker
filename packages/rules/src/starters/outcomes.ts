import type { StarterOutcomes } from '@werkerai/domain';
import { success_rate } from '../observability/work-metrics.ts';

/**
 * Ended requests a starter's factories need before their figures are
 * read as a result. Below it, one odd request moves every figure.
 */
export const starter_outcomes_minimum = 3;

/**
 * How the factories linked to a starter have done: requests ended,
 * the share done, and the typical cost of one. `enough` is false
 * below `starter_outcomes_minimum` ended requests.
 */
export function starter_outcomes(work: {
	readonly factories: number;
	readonly finished: number;
	readonly done: number;
	readonly cost_typical: number | null;
	readonly complete: boolean;
}): StarterOutcomes {
	return {
		factories: work.factories,
		finished: work.finished,
		done: work.done,
		succeeded: success_rate(work),
		cost_typical: work.finished > 0 ? work.cost_typical : null,
		complete: work.complete,
		enough: work.finished >= starter_outcomes_minimum,
	};
}
