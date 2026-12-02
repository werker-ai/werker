<script lang="ts">
	import RunView from '#lib/components/run/run-view.svelte';
	import { get_run_workflow } from '#lib/remote/runs.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const run = $derived(data.run);

	// Read without waiting: the page shows at once, and the workflow's
	// steps fill in the canvas when they arrive.
	const workflow = $derived(get_run_workflow(run.id));
	const snapshot = $derived(workflow.current ?? null);

	// ?tab=trace opens the run's trace; ?span= one span in it.
	const view = $derived(
		page.url.searchParams.get('tab') === 'trace'
			? 'trace'
			: 'activity',
	);

	const span = $derived(page.url.searchParams.get('span'));

	function navigate(next: {
		view: 'activity' | 'trace';
		span: string | null;
	}) {
		const url = new URL(page.url.href);

		if (next.view === 'trace') url.searchParams.set('tab', 'trace');
		else url.searchParams.delete('tab');

		if (next.span) url.searchParams.set('span', next.span);
		else url.searchParams.delete('span');
		void goto(url, {
			replace: true,
			reset: false,
		});
	}
</script>

<!-- Each execution owns its stream and state. Navigating directly to
     another run must not carry over its predecessor's live result. -->
{#key run.id}
	<RunView
		{run}
		{snapshot}
		permissions={data.run_permissions}
		can_view_audit={data.can_view_audit}
		{view}
		{span}
		onnavigate={navigate}
	/>
{/key}
