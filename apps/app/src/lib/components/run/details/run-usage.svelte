<script lang="ts">
	import { usage_copy } from '#lib/messaging.js';
	import { money, number_crunch } from '#lib/observability/format.js';
	import { label_wait_ms } from '#lib/run/label-wait.js';
	import { get_run_usage } from '#lib/remote/run-record.remote.js';
	import { invalidate } from '$app/navigation';
	import { model_cost_unknown } from '@werkerai/rules';
	import { onMount } from 'svelte';

	// Rows for the run's details list. Mounted once the run has stopped,
	// which is when the worker has recorded what its session spent.
	let {
		run_id,
		finished_at,
	}: { run_id: string; finished_at: string | null } = $props();

	const usage = $derived(await get_run_usage(run_id));

	// The outcome label and its classifier call are saved after the run
	// stops, once the live stream has closed. A run that stopped within
	// the label's time limit is read again after it (the page for its
	// outcome and this for its usage), so both show without a reload.
	onMount(() => {
		const wait = label_wait_ms(finished_at, Date.now());

		if (wait === null) return;

		// Only the run's own load (load_run_page depends on its path)
		// and this query; nothing else on the page is read again.
		const timer = setTimeout(() => {
			void invalidate(`/runs/${run_id}`);
			void get_run_usage(run_id).refresh();
		}, wait);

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
