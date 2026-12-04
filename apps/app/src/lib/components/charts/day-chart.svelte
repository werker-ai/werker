<!--
	Values per day, drawn as areas or as bars as the viewer chose
	(lib/charts/chart-kind.svelte.ts). Several series are stacked, or
	side by side when they measure the same thing twice.
-->
<script lang="ts" generics="Row extends { date: Date }">
	import { chart_kind } from '#lib/charts/chart-kind.svelte.js';
	import {
		chart_padding,
		chart_tooltip,
		short_date,
	} from '#lib/charts/style.js';
	import * as Chart from '@werkerai/ui/chart';
	import { curveMonotoneX } from 'd3-shape';
	import { AreaChart, BarChart } from 'layerchart';

	let {
		data,
		series,
		layout = 'stack',
		format,
		value_format = format,
		class: class_name = 'h-56',
	}: {
		data: Row[];
		series: {
			key: string;
			label: string;
			value: (row: Row) => number;
			color: string;
		}[];
		/** `group`: bars side by side, areas over each other. */
		layout?: 'stack' | 'group';
		/** A value on the axis. */
		format: (value: number) => string;
		/** A value in the tooltip, when it needs more detail. */
		value_format?: (value: number) => string;
		/** The chart's height. */
		class?: string;
	} = $props();

	const config = $derived(
		Object.fromEntries(
			series.map(({ key, label, color }) => [key, { label, color }]),
		) satisfies Chart.ChartConfig,
	);

	// About seven labels, ending today, so they fit on a phone whatever
	// the range: every fifth day of 30, every thirteenth of 90.
	const step = $derived(Math.max(1, Math.ceil(data.length / 7)));

	const ticks = $derived(
		data
			.filter((_, index) => (data.length - 1 - index) % step === 0)
			.map((row) => row.date),
	);

	const axes = $derived({
		xAxis: {
			rule: true,
			ticks,
			format: (value: Date) => short_date(value),
		},
		yAxis: { grid: true, rule: true, format },
		tooltip: {
			...chart_tooltip,
			header: { format: (value: Date) => short_date(value) },
			item: { ...chart_tooltip.item, format: value_format },
		},
	});
</script>

<Chart.Container {config} class={['aspect-auto w-full', class_name]}>
	{#if chart_kind.current === 'area'}
		<AreaChart
			{data}
			x="date"
			{series}
			seriesLayout={layout === 'stack' ? 'stack' : 'overlap'}
			padding={chart_padding}
			legend
			props={{ area: { curve: curveMonotoneX }, ...axes }}
		/>
	{:else}
		<BarChart
			{data}
			x="date"
			{series}
			seriesLayout={layout}
			bandPadding={0.3}
			padding={chart_padding}
			legend
			props={{ bars: { radius: 2, strokeWidth: 0 }, ...axes }}
		/>
	{/if}
</Chart.Container>
