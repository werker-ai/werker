<!-- What the latest run needs or is doing, above everything else on the page. A finished run has nothing to say here, so its detail is not read; otherwise it is read without holding the page. -->
<script lang="ts">
	import CurrentRunDetail from '#lib/components/item/current-run-detail.svelte';
	import type { RunStatus, RunSummary } from '@werkerai/domain';

	let { run }: { run: RunSummary } = $props();

	// The states current-run-detail.svelte has something to say about.
	const shown: readonly RunStatus[] = [
		'needs_input',
		'failed',
		'running',
		'queued',
	];
</script>

{#if shown.includes(run.status)}
	<svelte:boundary>
		<CurrentRunDetail {run} />
		<!-- Nothing in its place while it loads: it slides in. -->
		{#snippet pending()}{/snippet}
	</svelte:boundary>
{/if}
