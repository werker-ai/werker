<script lang="ts">
	import type { RunDetail } from '@werkerai/domain';
	import CreationView from './creation-view.svelte';

	let { run }: { run: RunDetail } = $props();

	// Match the route's async data boundary and keyed view lifecycle.
	const loaded = $derived(await Promise.resolve(run));
</script>

{#key loaded.id}
	<CreationView
		run={loaded}
		permissions={{ stop: true, run_agent: true, run_workflow: true }}
	/>
{/key}
