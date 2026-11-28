<script lang="ts">
	import * as CodeBlock from '@werkerai/ui/code-block';
	import * as highlighted from '@werkerai/ui/hooks/use-highlighted-code';

	let {
		code,
		language,
		fill = false,
	}: {
		code: string;
		/** A twinkleplop language (see lib/highlighter.ts), or `text`. */
		language: string;
		/** Fill the height it is given and scroll inside, not stop at 24rem. */
		fill?: boolean;
	} = $props();

	// Highlighted with twinkleplop; `text` has no grammar, so stays plain.
	const lines = highlighted.useHighlightedCode(
		() => code,
		() => language,
	);
</script>

<CodeBlock.Root
	size="sm"
	class={[
		'rounded-none border-0',
		fill && 'flex min-h-0 flex-1 flex-col',
	]}
>
	<CodeBlock.Content
		wrap
		class={['overflow-auto', fill ? 'min-h-0 flex-1' : 'max-h-96']}
	>
		{#each lines.current as line, index (index)}
			<CodeBlock.Line code={line} />
		{/each}
	</CodeBlock.Content>
</CodeBlock.Root>
