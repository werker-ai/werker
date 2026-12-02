<script lang="ts">
	import FileView from '#lib/components/run/results/file-view.svelte';
	import { markdown_copy } from '#lib/messaging.js';
	import { get_markdown_files } from './markdown-context.js';

	let { path }: { path: string } = $props();

	const context = get_markdown_files();

	// By full path, a path under /work, or a file name.
	const file = $derived(
		context.files.find(
			(candidate) =>
				candidate.path === path ||
				candidate.path === `/work/${path.replace(/^\.?\//, '')}` ||
				candidate.name === path,
		),
	);
</script>

{#if file && context.run_id}
	<FileView run_id={context.run_id} {file} />
{:else}
	<p
		class="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground"
	>
		{markdown_copy.missing_file(path)}
	</p>
{/if}
