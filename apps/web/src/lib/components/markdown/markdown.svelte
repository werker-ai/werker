<script lang="ts">
	import { node_children, parse_markdown } from '#lib/markdown.js';
	import type { RunFile } from '@werkerai/domain';
	import { set_markdown_files } from './markdown-context.js';
	import MarkdownNodes from './markdown-nodes.svelte';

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

	const doc = $derived(parse_markdown(text));
</script>

<!-- Rendered from parsed nodes with components; no HTML from the text
     is ever inserted, so model output cannot add markup or scripts. -->
<div
	class="grid min-w-0 grid-cols-1 gap-3 text-sm leading-relaxed wrap-break-word"
>
	<MarkdownNodes {doc} nodes={node_children(doc, 0)} />
</div>
