<script lang="ts">
	import type { Mentionable } from '#lib/new-picks.js';
	// The test replaces this module with a stand-in form.
	import { queue_run } from '#lib/runs.remote.js';
	import Composer from './composer.svelte';

	let { mentionable }: { mentionable?: Mentionable } = $props();
</script>

<Composer
	form={queue_run}
	{mentionable}
	models={[{ id: 'model', label: 'Model', adapter: 'test' }]}
/>
