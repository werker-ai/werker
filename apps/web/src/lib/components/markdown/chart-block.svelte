<script lang="ts">
	import { parse_chart_spec } from '#lib/chart-spec.js';
	import RunCode from '#lib/components/run/run-code.svelte';
	import * as Chart from '#lib/components/ui/chart/index.js';
	import { AreaChart, BarChart, LineChart } from 'layerchart';

	let { text }: { text: string } = $props();

	const parsed = $derived(parse_chart_spec(text));
	// One colour per series. The theme's chart colours are greys, so
	// results use distinct ones, in the dashboard's style.
	const colors = [
		'oklch(0.696 0.17 162.48)',
		'oklch(0.606 0.25 292.717)',
		'oklch(0.685 0.169 237.323)',
		'oklch(0.769 0.188 70.08)',
		'oklch(0.645 0.246 16.439)',
	];
	const series = $derived(
		'spec' in parsed
			? parsed.spec.y.map((key, index) => ({
					key,
					label: key,
					color: colors[index % colors.length]!,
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
					legend={series.length > 1}
				/>
			{:else if spec.type === 'line'}
				<LineChart
					data={spec.data}
					x={spec.x}
					{series}
					legend={series.length > 1}
				/>
			{:else}
				<AreaChart
					data={spec.data}
					x={spec.x}
					{series}
					legend={series.length > 1}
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
