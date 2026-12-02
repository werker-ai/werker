import {
	metric_change_minimum,
	type WorkMetrics,
	type WorkMetricsPair,
	type WorkSummary,
} from '@werkerai/domain';

/** Share of the ended work that was done, 0 to 1; null with none ended. */
export const success_rate = (
	metrics: Pick<WorkMetrics, 'finished' | 'done'>,
) => (metrics.finished > 0 ? metrics.done / metrics.finished : null);

/** Share of the judge's verdicts that were a pass; null with none. */
export const pass_rate = (
	metrics: Pick<WorkMetrics, 'scored' | 'passed'>,
) => (metrics.scored > 0 ? metrics.passed / metrics.scored : null);

/**
 * Times a person stepped in per ended piece of work; null with none
 * ended. Not rounded: the views round what they show.
 */
export const stepped_in_rate = (
	metrics: Pick<WorkMetrics, 'finished' | 'interventions'>,
) =>
	metrics.finished > 0
		? metrics.interventions / metrics.finished
		: null;

/**
 * Whether both periods ended enough work for a change between them to
 * mean something. With fewer, one odd run moves every figure.
 */
export const enough_work = (pair: WorkMetricsPair) =>
	pair.current.finished >= metric_change_minimum &&
	pair.previous.finished >= metric_change_minimum;

/**
 * How much a figure changed from the period before, as a share of
 * what it was (0.25 is a quarter more). Null when either is missing or
 * it was 0 before, where a share has no meaning.
 */
export function metric_change(
	current: number | null,
	previous: number | null,
) {
	if (current === null || previous === null || previous === 0)
		return null;

	return (current - previous) / previous;
}

/**
 * How much a rate changed, in points (0.1 is ten points more): shares
 * of a share mislead. Null when either is missing.
 */
export function rate_change(
	current: number | null,
	previous: number | null,
) {
	return current === null || previous === null
		? null
		: current - previous;
}

/**
 * The five metrics of a period with how each moved from the period
 * before. No change is given unless both periods ended enough work.
 */
export function work_figures(
	pair: WorkMetricsPair,
): Pick<WorkSummary, 'comparable' | 'figures'> {
	const { current, previous } = pair;
	const comparable = enough_work(pair);

	const figure = (
		value: (metrics: WorkMetrics) => number | null,
		change = metric_change,
	) => ({
		value: value(current),
		change: comparable
			? change(value(current), value(previous))
			: null,
	});

	return {
		comparable,
		figures: {
			volume: figure((metrics) => metrics.finished),
			success: figure(success_rate, rate_change),
			cost: figure((metrics) => metrics.cost_typical),
			time: figure((metrics) => metrics.work_ms_typical),
			stepped_in: figure(stepped_in_rate),
		},
	};
}
