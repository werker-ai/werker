<script lang="ts">
	import RunView from '#lib/components/run/run-view.svelte';
	import { get_run, get_run_workflow } from '#lib/runs.remote.js';
	import { page } from '$app/state';

	const [run, snapshot] = $derived(
		await Promise.all([
			get_run(page.params.id ?? ''),
			get_run_workflow(page.params.id ?? ''),
		]),
	);
</script>

<!-- Each execution owns its stream and state. Navigating directly to
     another run must not carry over its predecessor's live result. -->
{#key run.id}
	<RunView
		{run}
		{snapshot}
		permissions={page.data.run_permissions}
		can_view_audit={page.data.can_view_audit}
	/>
{/key}
