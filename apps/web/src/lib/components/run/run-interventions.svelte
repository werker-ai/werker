<script lang="ts">
	import { runs_copy } from '#lib/messaging.js';
	import {
		intervention_count,
		intervention_parts,
	} from '#lib/run/account.js';
	import { get_run_interventions } from '#lib/runs.remote.js';

	// A row for the run's details list: how many times a person
	// answered it, stopped it or ran it again after it failed.
	let { run_id }: { run_id: string } = $props();

	const interventions = $derived(await get_run_interventions(run_id));
	const count = $derived(intervention_count(interventions));

	const parts = $derived(
		intervention_parts
			.filter((part) => interventions[part] > 0)
			.map((part) =>
				runs_copy.intervention_part[part](interventions[part]),
			)
			.join(', '),
	);
</script>

<dt
	class="text-muted-foreground"
	title={runs_copy.interventions_title}
>
	{runs_copy.interventions}
</dt>
<dd title={runs_copy.interventions_title}>
	{#if count === 0}
		<span class="text-muted-foreground">
			{runs_copy.interventions_none}
		</span>
	{:else}
		<span class="tabular-nums">
			{runs_copy.interventions_times(count)}
		</span>
		<span class="text-muted-foreground">({parts})</span>
	{/if}
</dd>
