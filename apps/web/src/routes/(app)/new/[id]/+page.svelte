<script lang="ts">
	import CreationView from '#lib/components/creation/creation-view.svelte';
	import { get_run } from '#lib/runs.remote.js';
	import { page } from '$app/state';

	const run = $derived(await get_run(page.params.id ?? ''));
</script>

<!-- Each creation owns its stream and state, as each run's page does. -->
{#key run.id}
	<CreationView {run} permissions={page.data.run_permissions} />
{/key}
