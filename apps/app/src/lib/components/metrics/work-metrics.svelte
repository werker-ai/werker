<!-- The five metrics per piece of work, for the workspace or one workflow, agent, factory or room. -->
<script lang="ts">
	import {
		metrics_copy as copy,
		observability_copy,
	} from '#lib/messaging.js';
	import {
		duration,
		money,
		percent,
	} from '#lib/observability/format.js';
	import { get_work_metrics } from '#lib/remote/observability.remote.js';
	import {
		metric_change_minimum,
		type ObservabilityRange,
		type WorkScope,
	} from '@werkerai/domain';
	import { shown_change } from './change.js';
	import MetricTile from './metric-tile.svelte';

	let {
		scope,
		range = '30d',
	}: { scope: WorkScope; range?: ObservabilityRange } = $props();

	const summary = $derived(await get_work_metrics({ scope, range }));
	const now = $derived(summary.current);
	const figures = $derived(summary.figures);
	const noun = $derived(copy.nouns[scope.kind]);

	const range_label = $derived(
		observability_copy.ranges[range].toLowerCase(),
	);

	const against = $derived(copy.change_title(range_label));

	const one_decimal = (value: number) =>
		value.toFixed(1).replace(/\.0$/, '');
</script>

<section
	class="grid gap-2"
	aria-label={copy.heading(noun, range_label)}
>
	<h2 class="text-sm font-medium">
		{copy.heading(noun, range_label)}
	</h2>
	{#if now.started === 0 && summary.previous.started === 0}
		<p class="text-sm text-muted-foreground">
			{copy.none(noun, range_label)}
		</p>
	{:else}
		<div class="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
			<MetricTile
				label={copy.volume}
				title={copy.volume_title}
				value={String(now.finished)}
				detail={copy.began(now.started)}
				change={shown_change(figures.volume.change, {
					better: null,
					title: against,
				})}
			/>
			<MetricTile
				label={copy.success}
				title={copy.success_title}
				value={
					now.finished
						? percent(now.done, now.finished)
						: copy.empty_value
				}
				detail={
					now.scored
						? copy.judged(now.passed, now.scored)
						: copy.not_judged
				}
				change={shown_change(figures.success.change, {
					better: 'up',
					points: true,
					title: against,
				})}
			/>
			<MetricTile
				label={copy.cost}
				title={
					now.complete
						? copy.cost_title
						: `${copy.cost_title} ${copy.incomplete}`
				}
				value={
					now.cost_typical === null
						? copy.empty_value
						: `${money(now.cost_typical)}${now.complete ? '' : '*'}`
				}
				detail={
					now.cost_high === null
						? copy.in_all(money(now.cost_total))
						: `${copy.high(money(now.cost_high))} · ${copy.in_all(money(now.cost_total))}`
				}
				change={shown_change(figures.cost.change, {
					better: 'down',
					title: against,
				})}
			/>
			<MetricTile
				label={copy.time}
				title={copy.time_title}
				value={
					now.work_ms_typical === null
						? copy.empty_value
						: duration(now.work_ms_typical)
				}
				detail={
					now.work_ms_high === null
						? undefined
						: copy.high(duration(now.work_ms_high))
				}
				change={shown_change(figures.time.change, {
					better: 'down',
					title: against,
				})}
			/>
			<MetricTile
				label={copy.stepped_in}
				title={copy.stepped_in_title}
				value={
					figures.stepped_in.value === null
						? copy.empty_value
						: one_decimal(figures.stepped_in.value)
				}
				detail={copy.times(now.interventions)}
				change={shown_change(figures.stepped_in.change, {
					better: 'down',
					title: against,
				})}
			/>
		</div>
		{#if !summary.comparable}
			<p class="text-xs text-muted-foreground">
				{copy.too_few(metric_change_minimum)}
			</p>
		{/if}
		{#if scope.kind !== 'workspace' && now.cost_mean !== null}
			<p class="text-xs text-muted-foreground">
				{copy.projection(
					now.finished,
					noun,
					money(now.cost_mean),
					money(now.cost_mean * 100),
					money(now.cost_mean * 1000),
				)}
			</p>
		{/if}
	{/if}
</section>
