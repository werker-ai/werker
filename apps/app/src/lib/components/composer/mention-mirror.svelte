<script lang="ts">
	import { mention_segments } from '#lib/mentions/ranges.js';
	import { cn } from '@werkerai/ui/utils';

	let {
		text,
		handles,
		scroll_top = 0,
		class: class_name = '',
	}: {
		/** What is in the text box, character for character. */
		text: string;
		/** The handles shown as badges, without the `@`. */
		handles: Iterable<string>;
		/** How far the text box is scrolled, so the badges move with it. */
		scroll_top?: number;
		/**
		 * The text box's padding, font size and line height, so every
		 * character lands where the text box draws it.
		 */
		class?: string;
	} = $props();

	const segments = $derived(mention_segments(text, handles));
</script>

<!--
	Drawn behind a transparent text box: the same text, invisible, with
	a badge background behind each recognised mention. The text box's
	own text sits on top, so the caret, selection, input methods, undo
	and screen readers are the browser's own. Wrapping matches because
	both reserve the scrollbar's space and break lines the same way.
-->
<div
	aria-hidden="true"
	data-slot="mention-mirror"
	class="pointer-events-none absolute inset-0 scrollbar-gutter-stable overflow-hidden"
>
	<div
		class={cn(
			'wrap-break-word whitespace-pre-wrap text-transparent',
			class_name,
		)}
		style:transform="translateY({-scroll_top}px)"
	>
		{#each segments as segment, index (index)}
			{#if segment.mention}
				<span
					data-mention
					class="rounded-sm bg-accent shadow-[0_0_0_2px_var(--accent)]"
				>
					{segment.text}
				</span>
			{:else}
				{segment.text}
			{/if}
		{/each}
		<!-- A last empty line still takes its height, as in the text box. -->
		{' '}
	</div>
</div>
