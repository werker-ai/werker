<script lang="ts">
	import { app_copy } from '#lib/messaging.js';

	/** Whether the page's live stream is connected. */
	let { connected }: { connected: boolean } = $props();
</script>

<span
	class="flex items-center gap-1.5 text-xs text-muted-foreground"
	role="status"
>
	<span class="relative flex size-2">
		{#if connected}
			<span
				class="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-75 motion-reduce:hidden"
			></span>
		{/if}
		<span
			class={[
				'relative inline-flex size-2 rounded-full',
				connected ? 'bg-emerald-500' : 'bg-amber-500',
			]}
		></span>
	</span>
	{connected ? app_copy.live : app_copy.reconnecting}
</span>
