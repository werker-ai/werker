<!-- How the factories made from a starter have done: requests finished, succeeded and typical cost, or that there is too little to say. -->
<script lang="ts">
	import { outcome_figures } from '#lib/factory/starter.js';
	import { starters_copy as copy } from '#lib/messaging.js';
	import type { StarterOutcomes } from '@werkerai/domain';

	let { outcomes }: { outcomes: StarterOutcomes } = $props();

	const figures = $derived(outcome_figures(outcomes));
</script>

<div
	class="grid gap-1 text-sm"
	aria-label={copy.outcomes}
	role="group"
>
	<p class="text-muted-foreground">
		{copy.factories(outcomes.factories)}
	</p>
	{#if outcomes.enough}
		<p class="flex flex-wrap gap-x-2 tabular-nums">
			<span>{copy.finished(outcomes.finished)}</span>
			{#if figures.percent !== null}
				<span aria-hidden="true" class="text-muted-foreground">
					·
				</span>
				<span>{copy.succeeded(figures.percent)}</span>
			{/if}
			{#if figures.cost !== null}
				<span aria-hidden="true" class="text-muted-foreground">
					·
				</span>
				<span>{copy.typical_cost(figures.cost)}</span>
			{/if}
		</p>
		{#if !outcomes.complete}
			<p class="text-xs text-muted-foreground">{copy.incomplete}</p>
		{/if}
	{:else if outcomes.factories > 0}
		<p class="text-muted-foreground">
			{copy.too_little(outcomes.finished)}
		</p>
	{/if}
</div>
