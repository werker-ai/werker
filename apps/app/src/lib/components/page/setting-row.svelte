<!--
	One setting in a card of settings: what it is on the left, the
	choice on the right. Rows in one card are divided by a line.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		id,
		title,
		description,
		control,
		children,
	}: {
		/** Names the row for assistive technology. */
		id: string;
		title: string;
		description?: string;
		control: Snippet;
		/** Notes under the description, such as an error. */
		children?: Snippet;
	} = $props();
</script>

<section
	class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4 first:pt-0 last:pb-0"
	aria-labelledby={id}
>
	<div class="grid min-w-0 flex-1 basis-72 gap-0.5">
		<h3 {id} class="text-sm font-medium">{title}</h3>
		{#if description}
			<p class="text-sm text-muted-foreground">{description}</p>
		{/if}
		{@render children?.()}
	</div>
	{@render control()}
</section>
