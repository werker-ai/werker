/**
 * What every chart in the app shares, so they look and line up alike:
 * colours from the theme's tokens (routes/layout.css), one plot inset,
 * and one tooltip.
 */

/** Series with a status meaning take that status's token. */
export const status_colours = {
	done: 'var(--success)',
	failed: 'var(--destructive)',
	stopped: 'var(--muted-foreground)',
	waiting: 'var(--warning)',
	active: 'var(--info)',
} as const;

/** The theme's series colours, for series with no status meaning. */
const series_colours = [
	'var(--chart-1)',
	'var(--chart-2)',
	'var(--chart-3)',
	'var(--chart-4)',
	'var(--chart-5)',
] as const;

/** The colour of a chart's nth series (from 0), repeating after five. */
export function series_colour(index: number) {
	return series_colours[index % series_colours.length]!;
}

/**
 * Room around the plot: on the left for value labels as wide as
 * `$0.0025`, on the right for half of the last date label, at the
 * bottom for the date labels and the legend. Charts
 * side by side use the same inset (and all show a legend), so their
 * plots are the same size and their axes line up.
 */
export const chart_padding = {
	top: 8,
	right: 20,
	bottom: 52,
	left: 52,
};

/**
 * The tooltip: the app's popover colours, no total row (cards beside
 * a chart give totals), and rows that are not dimmed to follow the
 * pointer, so every value stays readable.
 */
export const chart_tooltip = {
	hideTotal: true,
	item: { seriesKey: undefined },
	root: {
		variant: 'none' as const,
		classes: {
			container:
				'bg-popover text-popover-foreground rounded-md border px-3 py-1.5 text-sm shadow-md',
		},
	},
};

/** A day on an axis or in a tooltip: `10 Nov`. */
export function short_date(value: Date) {
	return value.toLocaleDateString(undefined, {
		month: 'short',
		day: 'numeric',
	});
}
