<!-- A text with the words of a search marked in it. -->
<script lang="ts">
	import { marked_parts } from '#lib/docs/highlight.ts';

	type Props = { text: string; query: string };

	let { text, query }: Props = $props();
</script>

{#each marked_parts(text, query) as part, index (index)}
	{#if part.found}
		<mark class="rounded-xs bg-primary/25 text-inherit">
			{part.text}
		</mark>
	{:else}
		{part.text}
	{/if}
{/each}
