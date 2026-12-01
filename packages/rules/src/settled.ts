/**
 * How a decision in code reads a classify@1 yes/no probability: at
 * or above `yes` it is yes, at or below `no` it is no, and the band
 * between is unsettled, given its own way rather than a forced yes or
 * no (apps/site/src/content/docs/engineering/decision-models.md, "How a decision model is used").
 */
export const settled_band = { yes: 0.7, no: 0.3 } as const;

export type SettledAnswer = 'yes' | 'no' | 'unsettled';

/** The answer a probability gives; unsettled for one outside 0 to 1. */
export function settled_answer(probability: number): SettledAnswer {
	if (!(probability >= 0 && probability <= 1)) return 'unsettled';

	if (probability >= settled_band.yes) return 'yes';

	return probability <= settled_band.no ? 'no' : 'unsettled';
}
