<script lang="ts">
	import CreationView from '#lib/components/creation/creation-view.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const run = $derived(data.run);
</script>

<!-- Each creation owns its stream and state, as each run's page does. -->
{#key run.id}
	<CreationView
		{run}
		permissions={data.run_permissions}
		can_admin={data.can_admin}
		instance_admin={data.instance_admin}
	/>
{/key}
