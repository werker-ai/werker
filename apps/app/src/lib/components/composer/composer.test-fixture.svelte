<script lang="ts">
	import type {
		Mentionable,
		Picks,
	} from '#lib/mentions/new-picks.js';
	import type { AttachmentLimits } from '@werkerai/domain';
	// The test replaces this module with a stand-in form.
	import { queue_run } from '#lib/remote/runs.remote.js';
	import Composer from './composer.svelte';

	let {
		mentionable,
		picked,
		attachment_limits = null,
	}: {
		mentionable?: Mentionable;
		picked?: Picks;
		attachment_limits?: AttachmentLimits | null;
	} = $props();
</script>

<Composer
	form={queue_run}
	{mentionable}
	{picked}
	{attachment_limits}
	models={[{ id: 'model', label: 'Model', adapter: 'test' }]}
/>
