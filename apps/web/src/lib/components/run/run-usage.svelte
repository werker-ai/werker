<script lang="ts">
	import { usage_copy } from '#lib/messaging.js';
	import { money, number_crunch } from '#lib/observability-format.js';
	import { get_run_usage } from '#lib/runs.remote.js';
	import {
		model_cost_unknown,
		outcome_label_timeout_ms,
	} from '@werkerai/rules';
	import { onMount } from 'svelte';

	// Rows for the run's details list. Mounted once the run has stopped,
	// which is when the worker has recorded what its session spent.
	let {
		run_id,
		finished_at,
	}: { run_id: string; finished_at: string | null } = $props();

	const usage = $derived(await get_run_usage(run_id));

	// The outcome label's classifier call is added to the usage after
	// the run stops, within the label's time limit. A run that stopped
	// within that time is read once more after it.
	onMount(() => {
		if (!finished_at) return;

		const wait =
			Date.parse(finished_at) +
			outcome_label_timeout_ms +
			1000 -
			Date.now();

		if (!(wait > 0)) return;

		const timer = setTimeout(
			() => void get_run_usage(run_id).refresh(),
			wait,
		);

		return () => clearTimeout(timer);
	});

	const input = $derived(
		usage.reduce((sum, row) => sum + row.input_tokens, 0),
	);

	const output = $derived(
		usage.reduce((sum, row) => sum + row.output_tokens, 0),
	);

	const cost = $derived(
		usage.reduce((sum, row) => sum + row.cost, 0),
	);

	// A model its catalog gives no price is not counted as free.
	const unpriced = $derived(usage.filter(model_cost_unknown).length);

	const cost_label = $derived.by(() => {
		if (unpriced === 0) return money(cost);

		if (unpriced === usage.length) return usage_copy.cost_unknown;

		return usage_copy.run_cost_part_unknown(money(cost));
	});
</script>

{#if usage.length > 0}
	<dt class="text-muted-foreground">{usage_copy.run_tokens}</dt>
	<dd class="tabular-nums">
		{usage_copy.run_tokens_value(
			number_crunch(input),
			number_crunch(output),
		)}
	</dd>
	<dt class="text-muted-foreground">{usage_copy.run_cost}</dt>
	<dd
		class="tabular-nums"
		title={unpriced ? usage_copy.cost_unknown_note : undefined}
	>
		{cost_label}
	</dd>
{/if}
