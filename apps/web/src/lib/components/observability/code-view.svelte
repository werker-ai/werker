<!-- Ported from my-pi's pi-observability (components/code-block.svelte), on Werker's code-block primitive and twinkleplop highlighting. -->
<script lang="ts">
	import CopyButton from '#lib/components/copy-button.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import * as CodeBlock from '@werkerai/ui/code-block';
	import * as highlighted from '@werkerai/ui/hooks/use-highlighted-code';
	import { cn } from '@werkerai/ui/utils';

	let {
		code,
		language,
		label,
		class: class_name,
	}: {
		code: string;
		/** A twinkleplop language (see lib/highlighter.ts), or `text`. */
		language: string;
		/** Header text; the copy button shows only with a label. */
		label?: string;
		class?: string;
	} = $props();

	const lines = highlighted.useHighlightedCode(
		() => code,
		() => language,
	);
</script>

<CodeBlock.Root size="sm" class={cn('min-w-0', class_name)}>
	{#if label}
		<div class="flex items-center gap-2 border-b py-1 pr-1 pl-3">
			<span class="mr-auto text-xs font-medium text-muted-foreground"
				>{label}</span
			>
			<CopyButton value={code} label={copy.copy_fact(label)} />
		</div>
	{/if}
	<CodeBlock.Content wrap class="max-h-[inherit] overflow-auto">
		{#each lines.current as line, index (index)}
			<CodeBlock.Line code={line} />
		{/each}
	</CodeBlock.Content>
</CodeBlock.Root>
