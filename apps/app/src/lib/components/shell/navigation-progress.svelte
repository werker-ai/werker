<!-- A thin bar along the top of the page while the next page loads, so a click is answered at once even when the page it opens waits for its data. -->
<script lang="ts">
	import { app_copy } from '#lib/messaging.js';
	import { wait_show } from '#lib/motion.js';
	import { navigating } from '$app/state';
</script>

{#if navigating.to}
	<div
		role="progressbar"
		aria-label={app_copy.loading}
		class="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden"
		in:wait_show
	>
		<div class="h-full w-full animate-pulse bg-primary"></div>
	</div>
{/if}
