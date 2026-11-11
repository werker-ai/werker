<script lang="ts">
	import { parse_chart_spec } from '#lib/chart-spec.js';
	import {
		chart_padding,
		chart_tooltip,
		series_colour,
	} from '#lib/chart-style.js';
	import RunCode from '#lib/components/run/run-code.svelte';
	import * as Chart from '#lib/components/ui/chart/index.js';
	import { AreaChart, BarChart, LineChart } from 'layerchart';

	let { text }: { text: string } = $props();

	const parsed = $derived(parse_chart_spec(text));

	// One of the theme's series colours per series.
	const series = $derived(
		'spec' in parsed
			? parsed.spec.y.map((key, index) => ({
					key,
					label: key,
					color: series_colour(index),
				}))
			: [],
	);

	const config = $derived(
		Object.fromEntries(
			series.map((item) => [
				item.key,
				{ label: item.label, color: item.color },
			]),
		) satisfies Chart.ChartConfig,
	);
</script>

{#if 'spec' in parsed}
	{@const spec = parsed.spec}
	<figure class="grid gap-2 rounded-lg border p-3">
		{#if spec.title}
			<figcaption class="text-sm font-medium">
				{spec.title}
			</figcaption>
		{/if}
		<Chart.Container {config} class="aspect-auto h-64 w-full">
			{#if spec.type === 'bar'}
				<BarChart
					data={spec.data}
					x={spec.x}
					{series}
					seriesLayout={series.length > 1 ? 'group' : 'overlap'}
					padding={chart_padding}
					legend
					props={{ tooltip: chart_tooltip }}
				/>
			{:else if spec.type === 'line'}
				<LineChart
					data={spec.data}
					x={spec.x}
					{series}
					padding={chart_padding}
					legend
					props={{ tooltip: chart_tooltip }}
				/>
			{:else}
				<AreaChart
					data={spec.data}
					x={spec.x}
					{series}
					padding={chart_padding}
					legend
					props={{ tooltip: chart_tooltip }}
				/>
			{/if}
		</Chart.Container>
	</figure>
{:else}
	<!-- A chart that cannot be drawn shows its source and why. -->
	<div class="grid gap-1">
		<div class="overflow-hidden rounded-lg border">
			<RunCode code={text} language="json" />
		</div>
		<p class="text-xs text-muted-foreground">{parsed.problem}</p>
	</div>
{/if}
