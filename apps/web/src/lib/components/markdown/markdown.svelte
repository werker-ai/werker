<script lang="ts">
	import { markdown_tokens } from '#lib/markdown.js';
	import type { RunFile } from '@werkerai/domain';
	import MarkdownBlocks from './markdown-blocks.svelte';
	import { set_markdown_files } from './markdown-context.js';

	type Props = {
		/** Markdown, usually written by a model. */
		text: string;
		/** The run's files, for ```file blocks. */
		files?: readonly RunFile[];
		run_id?: string | null;
	};

	let { text, files = [], run_id = null }: Props = $props();

	set_markdown_files({
		get files() {
			return files;
		},
		get run_id() {
			return run_id;
		},
	});

	const tokens = $derived(markdown_tokens(text));
</script>

<!-- Rendered from tokens with components; no HTML from the text is
     ever inserted, so model output cannot add markup or scripts. -->
<div
	class="grid min-w-0 grid-cols-1 gap-3 text-sm leading-relaxed wrap-break-word"
>
	<MarkdownBlocks {tokens} />
</div>
