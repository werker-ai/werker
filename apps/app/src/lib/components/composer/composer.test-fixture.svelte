<script lang="ts">
	import type {
		Mentionable,
		Picks,
	} from '#lib/mentions/new-picks.js';
	// The test replaces this module with a stand-in form.
	import { queue_run } from '#lib/remote/runs.remote.js';
	import Composer from './composer.svelte';

	let {
		mentionable,
		picked,
	}: { mentionable?: Mentionable; picked?: Picks } = $props();
</script>

<Composer
	form={queue_run}
	{mentionable}
	{picked}
	models={[{ id: 'model', label: 'Model', adapter: 'test' }]}
/>
