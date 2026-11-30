<!-- Markdown to read. Long text is cut until asked for. -->
<script lang="ts">
	import Markdown from '#lib/components/markdown/markdown.svelte';
	import { item_copy } from '#lib/messaging.js';
	import { Button } from '@werkerai/ui/button';

	let { text }: { text: string } = $props();

	let all = $state(false);

	const long = $derived(
		text.length > 1200 || text.split('\n').length > 16,
	);
</script>

<div class={long && !all ? 'max-h-80 overflow-hidden' : ''}>
	<Markdown {text} />
</div>
{#if long}
	<Button
		variant="link"
		size="sm"
		class="w-fit px-0"
		aria-expanded={all}
		onclick={() => (all = !all)}
	>
		{all ? item_copy.show_less : item_copy.show_all}
	</Button>
{/if}
