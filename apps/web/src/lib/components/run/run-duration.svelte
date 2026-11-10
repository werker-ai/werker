<script lang="ts">
	import { clock } from '#lib/clock.svelte.js';
	import { format_duration, run_elapsed } from '#lib/duration.js';
	import type { RunSummary } from '@werkerai/domain';

	let {
		run,
		fallback = '',
	}: {
		run: Pick<RunSummary, 'status' | 'started_at' | 'finished_at'>;
		/** Shown when the run has no elapsed time yet. */
		fallback?: string;
	} = $props();

	// Only a running run reads the clock, so only it ticks.
	const elapsed = $derived(
		run_elapsed(run, run.status === 'running' ? clock.now : 0),
	);
</script>

<span class="tabular-nums"
	>{elapsed === null ? fallback : format_duration(elapsed)}</span
>
