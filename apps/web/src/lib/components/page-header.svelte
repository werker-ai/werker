<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		description,
		one_line = false,
		actions,
	}: {
		title: string;
		description?: string;
		/** Keep the description to one line; all of it shows on hover. */
		one_line?: boolean;
		actions?: Snippet;
	} = $props();
</script>

<header
	class="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5"
>
	<div class="grid min-w-0 gap-1">
		<h1
			class="border-s-4 border-primary ps-3 text-3xl font-semibold tracking-tight sm:text-4xl"
		>
			{title}
		</h1>
		{#if description}
			<p
				class={[
					'text-sm text-muted-foreground',
					one_line && 'line-clamp-1 max-w-[70ch]',
				]}
				title={one_line ? description : undefined}
			>
				{description}
			</p>
		{/if}
	</div>
	{@render actions?.()}
</header>
