<script lang="ts">
	import {
		chart_padding,
		chart_tooltip as shared_tooltip,
		short_date,
		status_colours,
	} from '#lib/charts/style.js';
	import {
		activity_points,
		type ActivityPoint,
	} from '#lib/components/dashboard/dashboard-stats.js';
	import Hint from '#lib/components/hint.svelte';
	import { dashboard_copy } from '#lib/messaging.js';
	import ChartAreaIcon from '@lucide/svelte/icons/chart-area';
	import ChartColumnIcon from '@lucide/svelte/icons/chart-column';
	import type { RunOverview } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Chart from '@werkerai/ui/chart';
	import * as ToggleGroup from '@werkerai/ui/toggle-group';
	import { curveMonotoneX } from 'd3-shape';
	import { AreaChart, BarChart } from 'layerchart';

	/** Runs queued per day, stacked by how they stand now. */
	let { days }: { days: RunOverview['days'] } = $props();

	const activity = $derived(activity_points(days));

	// Each outcome takes its status colour from the theme.
	const chart_config = {
		done: { label: dashboard_copy.done, color: status_colours.done },
		failed: {
			label: dashboard_copy.failed,
			color: status_colours.failed,
		},
		stopped: {
			label: dashboard_copy.stopped,
			color: status_colours.stopped,
		},
		waiting: {
			label: dashboard_copy.waiting,
			color: status_colours.waiting,
		},
		active: {
			label: dashboard_copy.in_progress,
			color: status_colours.active,
		},
	} satisfies Chart.ChartConfig;

	// How the activity chart is drawn. The choice is the viewer's and is
	// kept in this browser; storage can be unavailable, so it is optional.
	type ChartKind = 'area' | 'bars';

	const chart_kind_key = 'werker:dashboard-chart';

	function stored_chart_kind(): ChartKind {
		try {
			return localStorage.getItem(chart_kind_key) === 'bars'
				? 'bars'
				: 'area';
		} catch {
			return 'area';
		}
	}

	let chart_kind = $state<ChartKind>(stored_chart_kind());

	function choose_chart_kind(value: string) {
		// Clicking the chosen one again sends an empty value; keep it.
		if (value !== 'area' && value !== 'bars') return;
		chart_kind = value;

		try {
			localStorage.setItem(chart_kind_key, value);
		} catch {
			// Not kept; the choice still holds for this visit.
		}
	}

	// Stacked, one layer per outcome, done at the bottom.
	const activity_series = (
		['done', 'failed', 'stopped', 'waiting', 'active'] as const
	).map((key) => ({
		key,
		label: chart_config[key].label,
		value: (point: ActivityPoint) => point[key],
		color: chart_config[key].color,
	}));

	// The same tooltip for both ways of drawing the chart.
	const chart_tooltip = {
		...shared_tooltip,
		header: { format: (value: Date) => short_date(value) },
	};
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{dashboard_copy.activity}</Card.Title>
		<Card.Description>
			{dashboard_copy.activity_description}
		</Card.Description>
		<Card.Action class="flex items-center gap-2">
			<ToggleGroup.Root
				type="single"
				variant="outline"
				size="sm"
				value={chart_kind}
				onValueChange={choose_chart_kind}
				aria-label={dashboard_copy.chart_kind}
			>
				<Hint text={dashboard_copy.chart_area}>
					{#snippet child(props)}
						<ToggleGroup.Item
							{...props}
							value="area"
							aria-label={dashboard_copy.chart_area}
						>
							<ChartAreaIcon />
						</ToggleGroup.Item>
					{/snippet}
				</Hint>
				<Hint text={dashboard_copy.chart_bars}>
					{#snippet child(props)}
						<ToggleGroup.Item
							{...props}
							value="bars"
							aria-label={dashboard_copy.chart_bars}
						>
							<ChartColumnIcon />
						</ToggleGroup.Item>
					{/snippet}
				</Hint>
			</ToggleGroup.Root>
			<Button variant="outline" size="sm" href="/runs">
				{dashboard_copy.view_runs}
			</Button>
		</Card.Action>
	</Card.Header>
	<Card.Content>
		<Chart.Container
			config={chart_config}
			class="aspect-auto h-56 w-full"
		>
			{#if chart_kind === 'area'}
				<AreaChart
					data={activity}
					x="date"
					series={activity_series}
					seriesLayout="stack"
					padding={chart_padding}
					legend
					props={{
						area: { curve: curveMonotoneX },
						xAxis: {
							rule: true,
							// Four labels, ending today, so they fit on a phone.
							ticks: activity
								.filter((_, index) => index % 4 === 1)
								.map((point) => point.date),
							format: (value: Date) => short_date(value),
						},
						yAxis: {
							grid: true,
							rule: true,
							format: (value: number) =>
								Number.isInteger(value) ? String(value) : '',
						},
						tooltip: chart_tooltip,
					}}
				/>
			{:else}
				<BarChart
					data={activity}
					x="date"
					series={activity_series}
					seriesLayout="stack"
					bandPadding={0.3}
					padding={chart_padding}
					legend
					props={{
						bars: { radius: 2, strokeWidth: 0 },
						xAxis: {
							rule: true,
							format: (value: Date) => short_date(value),
						},
						yAxis: {
							grid: true,
							rule: true,
							format: (value: number) =>
								Number.isInteger(value) ? String(value) : '',
						},
						tooltip: chart_tooltip,
					}}
				/>
			{/if}
		</Chart.Container>
	</Card.Content>
</Card.Root>
