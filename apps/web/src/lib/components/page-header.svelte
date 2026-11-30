<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import type { Snippet } from 'svelte';

	let {
		title,
		description,
		one_line = false,
		actions,
		edit_title,
		edit_description,
		facts,
	}: {
		title: string;
		description?: string;
		/** Keep the description to one line; show the full text on hover or focus. */
		one_line?: boolean;
		actions?: Snippet;
		/** Shown in place of the title, such as to edit it. */
		edit_title?: Snippet;
		/** Shown in place of the description, even when it is empty. */
		edit_description?: Snippet;
		/** Short facts under the description, such as when it works. */
		facts?: Snippet;
	} = $props();
</script>

<header
	class="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5"
>
	<div class="grid min-w-0 gap-1">
		<h1
			class="border-s-4 border-primary ps-3 text-3xl font-semibold tracking-tight sm:text-4xl"
		>
			<span data-motion-title class="inline-block max-w-full">
				{#if edit_title}{@render edit_title()}{:else}{title}{/if}
			</span>
		</h1>
		{#if edit_description}
			<p
				class={[
					'text-sm text-muted-foreground',
					one_line && 'line-clamp-1 max-w-[70ch]',
				]}
			>
				{@render edit_description()}
			</p>
		{:else if description}
			<p class="text-sm text-muted-foreground">
				<Hint
					text={one_line ? description : null}
					class={one_line ? 'line-clamp-1 max-w-[70ch]' : undefined}
				>
					{description}
				</Hint>
			</p>
		{/if}
		{#if facts}
			<div
				class="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1 text-sm text-muted-foreground"
			>
				{@render facts()}
			</div>
		{/if}
	</div>
	{@render actions?.()}
</header>
