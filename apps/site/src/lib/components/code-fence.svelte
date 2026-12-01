<!-- A code fence in a markdown document, with a button to copy it. -->
<script lang="ts">
	import * as CodeBlock from '@werkerai/ui/code-block';
	import type { Snippet } from 'svelte';

	type Props = {
		/** The code as written. */
		code: string;
		/** The highlighted `<pre>`. */
		children: Snippet;
	};

	let { code, children }: Props = $props();
</script>

<div class="group/code relative">
	{@render children()}
	<CodeBlock.CopyButton
		value={code}
		class="absolute inset-e-2 top-2 bg-card opacity-0 group-focus-within/code:opacity-100 group-hover/code:opacity-100 pointer-coarse:opacity-100"
	/>
</div>
