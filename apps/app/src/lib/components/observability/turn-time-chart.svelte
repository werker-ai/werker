<!-- Ported from my-pi's pi-observability (charts/turn-time-chart.svelte). -->
<script lang="ts">
	import { observability_copy } from '#lib/messaging.js';
	import { duration } from '#lib/observability-format.js';
	import type { TurnSpanRow } from '@werkerai/domain';
	import { BarChart, defaultChartPadding } from 'layerchart';

	let { turns }: { turns: readonly TurnSpanRow[] } = $props();

	// The residual is unattributed elapsed time, not measured overhead.
	const rows = $derived(
		turns.map((turn, index) => {
			const provider = turn.provider_ms ?? 0;
			const tool = turn.tool_ms ?? 0;

			return {
				turn: String(index + 1),
				provider,
				tool,
				other: Math.max(0, turn.duration_ms - provider - tool),
			};
		}),
	);

	// Thinner gaps as the bars get more numerous.
	function band_padding(count: number): number {
		if (count > 40) return 0.2;

		return count > 15 ? 0.35 : 0.55;
	}
</script>

<div class="h-64">
	<BarChart
		data={rows}
		x="turn"
		seriesLayout="stack"
		series={[
			{
				key: 'provider',
				label: observability_copy.series_model,
				color: 'var(--chart-1)',
			},
			{
				key: 'tool',
				label: observability_copy.series_tools,
				color: 'var(--chart-2)',
			},
			{
				key: 'other',
				label: observability_copy.series_other,
				color:
					'color-mix(in oklch, var(--muted-foreground) 45%, transparent)',
			},
		]}
		bandPadding={band_padding(rows.length)}
		legend
		props={{
			bars: { radius: 2, strokeWidth: 0 },
			yAxis: { format: duration, ticks: 4 },
			tooltip: {
				header: {
					format: (value: string) =>
						observability_copy.turn_tooltip(
							value,
							turns[Number(value) - 1]?.interrupted ?? false,
						),
				},
				item: { format: duration },
				hideTotal: true,
			},
		}}
		padding={defaultChartPadding({ left: 52, bottom: 48 })}
	/>
</div>
