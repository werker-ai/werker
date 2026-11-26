<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import type { Snippet } from 'svelte';

	type Props = {
		title: string;
		lead: string;
		/** `Updated 26 November 2026`. */
		dated: string;
		/** The same date, as `2026-11-26`. */
		date: string;
		/** The document as markdown, such as `/pricing.md`. */
		markdown: string;
		/** A link above the title, such as back to the list of posts. */
		before?: Snippet;
		children: Snippet;
		after?: Snippet;
	};

	let {
		title,
		lead,
		dated,
		date,
		markdown,
		before,
		children,
		after,
	}: Props = $props();
</script>

<!-- The copy fills the same width as the header above it. -->
<main class="mx-auto max-w-7xl px-5 sm:px-10">
	<article>
		<header class="py-12 lg:py-16">
			{@render before?.()}
			<h1
				class="font-display text-4xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl"
			>
				{title}
			</h1>
			<p class="mt-5 text-lg leading-relaxed text-muted-foreground">
				{lead}
			</p>
			<p
				class="mt-6 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground"
			>
				<time datetime={date}>{dated}</time>
				<!-- A file, not a page: the browser loads it itself. -->
				<a
					href={markdown}
					data-sveltekit-reload
					class="underline underline-offset-4 hover:text-foreground"
				>
					{chrome_copy.page.markdown}
				</a>
			</p>
		</header>
		<div class="prose border-t pt-10">
			{@render children()}
		</div>
	</article>
	{#if after}
		<aside class="mt-16 border-t pt-10">
			{@render after()}
		</aside>
	{/if}
</main>
