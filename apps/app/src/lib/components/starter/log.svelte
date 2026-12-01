<!-- A starter's newest few versions: who changed it, when and why, with the run that did it, and the way to the full History. -->
<script lang="ts">
	import { at_time } from '#lib/factory/status.js';
	import {
		starters_copy as copy,
		history_copy,
	} from '#lib/messaging.js';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import type { HistoryEntry } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';

	let {
		entries,
		shown = 5,
		open_history,
	}: {
		/** Newest first, as the history query gives them. */
		entries: readonly HistoryEntry[];
		shown?: number;
		/** Opens the full History sheet. */
		open_history: () => void;
	} = $props();

	const newest = $derived(entries.slice(0, shown));
</script>

<section class="grid gap-2" aria-label={copy.log}>
	<div class="flex items-center justify-between gap-2">
		<h2 class="text-sm font-medium">{copy.log}</h2>
		{#if entries.length > 0}
			<Button
				type="button"
				variant="link"
				size="sm"
				class="h-auto p-0 text-muted-foreground"
				onclick={open_history}
			>
				{copy.log_all}
			</Button>
		{/if}
	</div>
	{#if newest.length === 0}
		<p class="text-sm text-muted-foreground">{copy.log_empty}</p>
	{:else}
		<ol class="grid gap-3 text-sm">
			{#each newest as entry (entry.version)}
				<li class="grid min-w-0 gap-0.5">
					<p class="wrap-anywhere">
						{entry.reason ??
							history_copy.changes(entry.changes.length)}
					</p>
					<p
						class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"
					>
						<span>
							{copy.log_by(
								entry.actor_label ??
									history_copy.sources[entry.source],
								at_time(entry.created_at),
							)}
						</span>
						{#if entry.run_id}
							<a
								href={`/runs/${encodeURIComponent(entry.run_id)}`}
								class="inline-flex items-center gap-0.5 underline-offset-4 hover:text-foreground hover:underline"
							>
								{copy.log_run}<ArrowUpRightIcon class="size-3" />
							</a>
						{/if}
					</p>
				</li>
			{/each}
		</ol>
	{/if}
</section>
