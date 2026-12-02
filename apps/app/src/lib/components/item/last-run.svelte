<!-- The latest run's state and time, linking to it. -->
<script lang="ts">
	import RunStatusBadge from '#lib/components/run/run-status-badge.svelte';
	import { item_copy } from '#lib/messaging.js';
	import { date_and_time } from '#lib/observability/format.js';
	import type { RunSummary } from '@werkerai/domain';

	let { run }: { run: RunSummary | undefined } = $props();
</script>

{#if run}
	<a
		href={`/runs/${run.id}`}
		class="inline-flex items-center gap-2 underline-offset-4 hover:underline"
	>
		{item_copy.last_run}
		<RunStatusBadge status={run.status} />
		{date_and_time(run.finished_at ?? run.queued_at)}
	</a>
{:else}
	{item_copy.not_run}
{/if}
