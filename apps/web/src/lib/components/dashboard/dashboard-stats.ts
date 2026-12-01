/**
 * The dashboard's numbers, worked out from the workspace's run overview:
 * the four tiles for the last 7 days, the days the chart draws, and
 * whether there is anything to show at all.
 */

import { format_duration } from '#lib/duration.js';
import { dashboard_copy } from '#lib/messaging.js';
import type { RunOverview } from '@werkerai/domain';

/** One tile: a number about the last 7 days, and what it is out of. */
export type WeekStat = {
	id: 'runs' | 'success_rate' | 'median' | 'failed';
	label: string;
	value: string;
	/** Empty when the number needs no explaining. */
	note: string;
};

/** The tiles, in the order they are shown. */
export function week_stats(week: RunOverview['week']): WeekStat[] {
	const ended = week.done + week.failed;

	return [
		{
			id: 'runs',
			label: dashboard_copy.week_runs,
			value: String(week.runs),
			note: '',
		},
		{
			id: 'success_rate',
			label: dashboard_copy.success_rate,
			value:
				ended > 0
					? `${Math.round((week.done / ended) * 100)}%`
					: dashboard_copy.none,
			note:
				ended > 0
					? dashboard_copy.success_note(week.done, ended)
					: '',
		},
		{
			id: 'median',
			label: dashboard_copy.median,
			value:
				week.median_seconds === null
					? dashboard_copy.none
					: format_duration(week.median_seconds * 1000),
			note: dashboard_copy.median_note,
		},
		{
			id: 'failed',
			label: dashboard_copy.failed_week,
			value: String(week.failed),
			note: '',
		},
	];
}

/**
 * Each day as a local date, so the chart's axis labels it in the
 * viewer's zone.
 */
export function activity_points(days: RunOverview['days']) {
	return days.map((day) => {
		const [year, month, date] = day.date.split('-').map(Number);

		return { ...day, date: new Date(year, month - 1, date) };
	});
}

/** One day of the chart. */
export type ActivityPoint = ReturnType<
	typeof activity_points
>[number];

/** Whether the workspace has run or saved anything yet. */
export function has_runs(overview: RunOverview): boolean {
	return (
		overview.week.runs > 0 ||
		overview.saved.length > 0 ||
		overview.days.some(
			(day) =>
				day.done +
					day.failed +
					day.stopped +
					day.waiting +
					day.active >
				0,
		)
	);
}

/** A saved workflow's or agent's own page. */
export function saved_href(item: RunOverview['saved'][number]) {
	return item.kind === 'workflow'
		? `/workflows/${item.id}`
		: `/agents/${item.id}`;
}
