<!-- When a saved agent or workflow works by itself, in words. -->
<script lang="ts">
	import { item_copy, schedule_copy } from '#lib/messaging.js';
	import { get_schedule } from '#lib/remote/workflows.remote.js';

	let {
		target,
	}: { target: { workflow_id: string } | { agent_id: string } } =
		$props();

	const schedule = $derived(await get_schedule(target));
</script>

{#if !schedule}
	{item_copy.by_hand}
{:else if !schedule.enabled}
	{item_copy.schedule_off}
{:else}
	<span>
		<span
			class="inline-block font-medium text-foreground first-letter:uppercase"
		>
			{schedule_copy.repeats(schedule)}
		</span>{item_copy.in_zone(schedule.time_zone)}
	</span>
{/if}
