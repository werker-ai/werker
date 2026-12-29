<script lang="ts">
	import CsvTable from '#lib/components/markdown/csv-table.svelte';
	import Markdown from '#lib/components/markdown/markdown.svelte';
	import RunCode from '#lib/components/run/run-code.svelte';
	import { markdown_copy } from '#lib/messaging.js';
	import { file_kind, format_bytes } from '#lib/run/files.js';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import FileIcon from '@lucide/svelte/icons/file';
	import type { RunFile } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';

	type Props = {
		run_id: string;
		file: RunFile;
		/** The run's other files, for ```file blocks in a markdown file. */
		files?: readonly RunFile[];
	};

	let { run_id, file, files = [] }: Props = $props();

	const href = $derived(`/runs/${run_id}/files/${file.id}`);
	const kind = $derived(file_kind(file));

	async function load_text(url: string) {
		const response = await fetch(url);

		if (!response.ok) throw new Error(response.statusText);

		return response.text();
	}
</script>

<figure class="grid min-w-0 overflow-hidden rounded-lg border">
	<figcaption
		class="flex items-center gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs"
	>
		<FileIcon class="size-3.5 shrink-0 text-muted-foreground" />
		<span class="truncate font-mono">{file.path}</span>
		<span class="shrink-0 text-muted-foreground">
			{format_bytes(file.size)}
		</span>
		<Button
			variant="ghost"
			size="sm"
			class="ms-auto h-6 px-2"
			href={`${href}?download`}
			download={file.name}
		>
			<DownloadIcon />
			<span class="sr-only sm:not-sr-only"
				>{markdown_copy.download}</span
			>
		</Button>
	</figcaption>
	<div class="min-w-0">
		{#if kind === 'image'}
			<img
				src={href}
				alt={file.name}
				class="mx-auto max-h-128 object-contain"
			/>
		{:else if kind === 'binary'}
			<p class="px-3 py-3 text-xs text-muted-foreground">
				{markdown_copy.no_preview}
			</p>
		{:else}
			{#key href}
				<svelte:boundary>
					{const content = $derived(await load_text(href))}
					<div class="p-3">
						{#if kind === 'csv' || kind === 'tsv'}
							<CsvTable
								text={content}
								delimiter={kind === 'tsv' ? '\t' : ','}
							/>
						{:else if kind === 'markdown'}
							<Markdown text={content} {files} {run_id} />
						{:else}
							<div class="overflow-hidden rounded-lg border">
								<RunCode code={content} language={kind} />
							</div>
						{/if}
					</div>
					{#snippet pending()}
						<p class="px-3 py-3 text-xs text-muted-foreground">
							{markdown_copy.loading}
						</p>
					{/snippet}
					{#snippet failed()}
						<p class="px-3 py-3 text-xs text-destructive">
							{markdown_copy.load_failed}
						</p>
					{/snippet}
				</svelte:boundary>
			{/key}
		{/if}
	</div>
</figure>
