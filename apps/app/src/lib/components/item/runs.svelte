<!-- A saved item's latest runs, each linking to its page. -->
<script lang="ts">
	import RunStatusBadge from '#lib/components/run/run-status-badge.svelte';
	import { item_copy } from '#lib/messaging.js';
	import { date_and_time } from '#lib/observability/format.js';
	import type { RunSummary } from '@werkerai/domain';

	let {
		runs,
		limit = runs.length,
		marked = null,
		marked_label = '',
	}: {
		runs: readonly RunSummary[];
		limit?: number;
		/** A run to point out, such as the one that made the workflow. */
		marked?: string | null;
		marked_label?: string;
	} = $props();
</script>

{#if runs.length === 0}
	<p class="text-sm text-muted-foreground">{item_copy.not_run}</p>
{:else}
	<ul class="divide-y rounded-lg border bg-card">
		{#each runs.slice(0, limit) as run (run.id)}
			<li>
				<a
					href={`/runs/${run.id}`}
					class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-accent"
				>
					<RunStatusBadge status={run.status} />
					<span class="flex-1 text-muted-foreground tabular-nums">
						{date_and_time(run.queued_at)}
					</span>
					{#if run.id === marked}
						<span class="text-xs text-muted-foreground">
							{marked_label}
						</span>
					{/if}
				</a>
			</li>
		{/each}
	</ul>
{/if}
