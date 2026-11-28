<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { runs_copy } from '#lib/messaging.js';
	import { run_progress } from '#lib/run/feed.js';
	import type { RunSummary } from '@werkerai/domain';

	let {
		run,
	}: {
		run: Pick<RunSummary, 'status' | 'steps_done' | 'steps_total'>;
	} = $props();

	const progress = $derived(run_progress(run));
</script>

{#if progress}
	<Hint
		class="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums"
		text={runs_copy.steps_progress(progress.done, progress.total)}
	>
		<span
			class="h-1.5 w-12 overflow-hidden rounded-full bg-muted"
			role="progressbar"
			aria-label={runs_copy.steps}
			aria-valuemin={0}
			aria-valuemax={progress.total}
			aria-valuenow={progress.done}
		>
			<span
				class="block h-full rounded-full bg-success transition-[width] duration-500"
				style:width="{(progress.done / progress.total) * 100}%"
			></span>
		</span>
		{progress.done}/{progress.total}
	</Hint>
{/if}
