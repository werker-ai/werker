<script lang="ts">
	import { usage_copy } from '#lib/messaging.js';
	import { compact_number, format_cost } from '#lib/numbers.js';
	import { get_run_usage } from '#lib/runs.remote.js';

	// Rows for the run's details list. Mounted once the run has stopped,
	// which is when the worker has recorded what it spent.
	let { run_id }: { run_id: string } = $props();

	const usage = $derived(await get_run_usage(run_id));

	const input = $derived(
		usage.reduce((sum, row) => sum + row.input_tokens, 0),
	);

	const output = $derived(
		usage.reduce((sum, row) => sum + row.output_tokens, 0),
	);

	const cost = $derived(
		usage.reduce((sum, row) => sum + row.cost, 0),
	);
</script>

{#if usage.length > 0}
	<dt class="text-muted-foreground">{usage_copy.run_tokens}</dt>
	<dd class="tabular-nums">
		{usage_copy.run_tokens_value(
			compact_number(input),
			compact_number(output),
		)}
	</dd>
	<dt class="text-muted-foreground">{usage_copy.run_cost}</dt>
	<dd class="tabular-nums">{format_cost(cost)}</dd>
{/if}
