<script lang="ts">
	import type { RunDetail } from '@werkerai/domain';
	import CreationView from './creation-view.svelte';

	let {
		run,
		can_admin = false,
	}: { run: RunDetail; can_admin?: boolean } = $props();

	// Match the route's async data boundary and keyed view lifecycle.
	const loaded = $derived(await Promise.resolve(run));
</script>

{#key loaded.id}
	<CreationView
		run={loaded}
		permissions={{
			stop: true,
			archive: true,
			run_agent: true,
			run_workflow: true,
		}}
		{can_admin}
		instance_admin={can_admin}
	/>
{/key}
