<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		description,
		actions,
	}: { title: string; description?: string; actions?: Snippet } =
		$props();
</script>

<header
	class="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5"
>
	<div class="grid gap-1">
		<h1
			class="border-s-4 border-primary ps-3 text-3xl font-semibold tracking-tight sm:text-4xl"
		>
			{title}
		</h1>
		{#if description}
			<p class="text-sm text-muted-foreground">{description}</p>
		{/if}
	</div>
	{@render actions?.()}
</header>
