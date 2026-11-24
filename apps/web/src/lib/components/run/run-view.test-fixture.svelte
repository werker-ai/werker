<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import type { RunDetail } from '@werkerai/domain';
	import RunView from './run-view.svelte';

	let {
		first,
		second,
		view = 'activity',
	}: {
		first: RunDetail;
		second: RunDetail;
		view?: 'activity' | 'trace';
	} = $props();

	let next = $state(false);

	// Match the route's async data boundary and keyed view lifecycle.
	const run = $derived(await Promise.resolve(next ? second : first));
</script>

<Button
	onclick={() => {
		next = true;
	}}
>
	Next run
</Button>
{#key run.id}
	<RunView
		{run}
		snapshot={null}
		{view}
		permissions={{
			stop: false,
			archive: false,
			run_agent: false,
			run_workflow: false,
		}}
	/>
{/key}
