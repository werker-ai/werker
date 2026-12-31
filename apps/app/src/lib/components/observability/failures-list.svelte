<!-- Ported from my-pi's pi-observability (components/failures-list.svelte). -->
<script lang="ts">
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		duration,
		relative_time,
		tool_display_name,
	} from '#lib/observability/format.js';
	import { run_title } from '#lib/run/feed.js';
	import type { FailureRow } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';

	let { failures }: { failures: readonly FailureRow[] } = $props();

	const now = Date.now();

	// The first line of the output names the problem; the drawer in the
	// trace view shows all of it.
	function first_lines(text: string | null): string {
		if (!text) return copy.no_error_output;

		return text.trim().split('\n').slice(0, 3).join('\n');
	}

	const href = (failure: FailureRow) =>
		`/runs/${failure.run_id}?tab=trace&span=${encodeURIComponent(failure.span_id)}`;
</script>

<ul class="divide-y">
	{#each failures as failure (`${failure.run_id}:${failure.span_id}`)}
		<li class="relative grid gap-1 px-4 py-3 hover:bg-muted/50">
			<div
				class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
			>
				<a
					href={href(failure)}
					class="font-mono font-medium after:absolute after:inset-0 hover:underline"
				>
					{failure.kind === 'tool'
						? tool_display_name(failure.name)
						: failure.name}
				</a>
				{#if failure.kind === 'model'}
					<Badge variant="outline">{copy.model_call}</Badge>
				{/if}
				{#if failure.exit_code !== null}
					<Badge variant="outline" class="tabular-nums">
						{copy.exit(failure.exit_code)}
					</Badge>
				{/if}
				<span class="text-xs text-muted-foreground">
					{run_title(failure)}
					{#if failure.duration_ms !== null}
						· {duration(failure.duration_ms)}
					{/if}
				</span>
				<span class="ml-auto text-xs text-muted-foreground">
					{relative_time(failure.ts, now)}
				</span>
			</div>
			<pre
				class={[
					'line-clamp-3 font-mono text-xs wrap-break-word whitespace-pre-wrap',
					failure.error_text
						? 'text-destructive'
						: 'text-muted-foreground',
				]}
				>{first_lines(failure.error_text)}</pre>
		</li>
	{:else}
		<li class="px-4 py-8 text-center text-sm text-muted-foreground">
			{copy.no_failures_range}
		</li>
	{/each}
</ul>
