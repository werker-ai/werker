<script lang="ts">
	import { scores_copy as copy } from '#lib/messaging.js';
	import { relative_time } from '#lib/observability/format.js';
	import { run_title } from '#lib/run/feed.js';
	import type { ScoreFailure } from '@werkerai/domain';

	/** The runs a score failed, newest first, each opening its run. */
	let { failures }: { failures: readonly ScoreFailure[] } = $props();

	const now = Date.now();
</script>

<ul class="divide-y">
	{#each failures as failure (failure.run_id)}
		<li class="relative grid gap-1 px-4 py-3 hover:bg-muted/50">
			<div
				class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
			>
				<a
					href="/runs/{failure.run_id}"
					class="font-medium after:absolute after:inset-0 hover:underline"
				>
					{run_title(failure)}
				</a>
				<span class="ml-auto text-xs text-muted-foreground">
					{relative_time(failure.scored_at, now)}
				</span>
			</div>
			<p class="text-sm wrap-break-word text-muted-foreground">
				{failure.reason ?? copy.no_reason}
			</p>
		</li>
	{:else}
		<li class="px-4 py-6 text-center text-sm text-muted-foreground">
			{copy.no_failing_runs}
		</li>
	{/each}
</ul>
