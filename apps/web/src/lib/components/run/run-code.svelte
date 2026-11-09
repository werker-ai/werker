<script lang="ts">
	import * as CodeBlock from '#lib/components/ui/code-block/index.js';
	import * as highlighted from '#lib/hooks/use-highlighted-code.svelte.js';

	let {
		code,
		language,
	}: {
		code: string;
		/** A twinkleplop language (see lib/highlighter.ts), or `text`. */
		language: string;
	} = $props();

	// Highlighted with twinkleplop; `text` has no grammar, so stays plain.
	const lines = highlighted.useHighlightedCode(
		() => code,
		() => language,
	);
</script>

<CodeBlock.Root size="sm" class="rounded-none border-0">
	<CodeBlock.Content wrap class="max-h-96 overflow-auto">
		{#each lines.current as line, index (index)}
			<CodeBlock.Line code={line} />
		{/each}
	</CodeBlock.Content>
</CodeBlock.Root>
