<!-- What a section shows while its data loads: the `pending` snippet of a <svelte:boundary>, sized like the section so the page does not jump when it arrives. -->
<script lang="ts">
	import { app_copy } from '#lib/messaging.js';
	import { Skeleton } from '@werkerai/ui/skeleton';

	let {
		class: size = 'h-32',
	}: {
		/** The placeholder's size, close to the section it stands for. */
		class?: string;
	} = $props();
</script>

<div role="status" class="min-w-0">
	<span class="sr-only">{app_copy.loading}</span>
	<Skeleton class={['w-full rounded-xl', size]} />
</div>
