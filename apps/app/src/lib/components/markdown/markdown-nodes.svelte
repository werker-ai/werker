<script lang="ts">
	import RunCode from '#lib/components/run/run-code.svelte';
	import {
		cell_align,
		code_fence,
		directive,
		emphasis,
		list_info,
		node_children,
		node_kind,
		node_plain_text,
		node_target,
		node_text,
		safe_href,
		source_parts,
		task_checked,
		type MarkdownDoc,
	} from '#lib/markdown/markdown.js';
	import * as Table from '@werkerai/ui/table';
	import ChartBlock from './chart-block.svelte';
	import CsvTable from './csv-table.svelte';
	import FileBlock from './file-block.svelte';
	import { leaf_directives } from './markdown-directives.js';
	import MarkdownNodes from './markdown-nodes.svelte';

	type Props = {
		doc: MarkdownDoc;
		/** The nodes to render, blocks or inline, in order. */
		nodes: readonly number[];
	};

	let { doc, nodes }: Props = $props();

	const heading_class = new Map([
		[1, 'text-xl font-semibold tracking-tight'],
		[2, 'text-lg font-semibold tracking-tight'],
		[3, 'text-base font-semibold'],
	]);

	const align_class = new Map([
		['right', 'text-end'],
		['center', 'text-center'],
	]);

	const kids = (node: number) => node_children(doc, node);

	const cells = (row: number) =>
		kids(row).filter((cell) => node_kind(doc, cell) === 'table_cell');

	const rows = (table: number, kind: string) =>
		kids(table).filter((row) => node_kind(doc, row) === kind);
</script>

<!-- Raw HTML, Svelte syntax and unknown directives: their source as
     text, with any markdown inside still rendered. -->
{#snippet source(node: number)}
	{#each source_parts(doc, node) as part, index (index)}
		{#if 'text' in part}
			<span class="whitespace-pre-wrap">{part.text}</span>
		{:else}
			<MarkdownNodes {doc} nodes={[part.node]} />
		{/if}
	{/each}
{/snippet}

{#each nodes as node (node)}
	{const kind = $derived(node_kind(doc, node))}
	{#if kind === 'text'}
		{node_text(doc, node)}
	{:else if kind === 'soft_break'}
		{'\n'}
	{:else if kind === 'paragraph'}
		<p><MarkdownNodes {doc} nodes={kids(node)} /></p>
	{:else if kind === 'heading'}
		{const depth = $derived(doc.buf.extra_at(node))}
		<svelte:element
			this={`h${Math.min(depth + 1, 6)}`}
			class="mt-2 {heading_class.get(depth) ?? 'font-semibold'}"
		>
			<MarkdownNodes {doc} nodes={kids(node)} />
		</svelte:element>
	{:else if kind === 'emphasis' || kind === 'strong_emphasis'}
		{const mark = $derived(emphasis(doc, node))}
		{#if mark.strong}
			<strong class="font-semibold">
				<MarkdownNodes {doc} nodes={kids(mark.inner)} />
			</strong>
		{:else}
			<em><MarkdownNodes {doc} nodes={kids(mark.inner)} /></em>
		{/if}
	{:else if kind === 'strikethrough'}
		<del><MarkdownNodes {doc} nodes={kids(node)} /></del>
	{:else if kind === 'superscript'}
		<sup><MarkdownNodes {doc} nodes={kids(node)} /></sup>
	{:else if kind === 'subscript'}
		<sub><MarkdownNodes {doc} nodes={kids(node)} /></sub>
	{:else if kind === 'code_span'}
		<code
			class="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"
		>
			{node_text(doc, node)}
		</code>
	{:else if kind === 'hard_break'}
		<br />
	{:else if kind === 'link'}
		{const href = $derived(
			safe_href(node_target(doc, node).href ?? ''),
		)}
		{#if href}
			<a
				{href}
				class="font-medium underline underline-offset-4"
				target={href.startsWith('#') ? undefined : '_blank'}
				rel="noopener noreferrer nofollow"
			>
				<MarkdownNodes {doc} nodes={kids(node)} />
			</a>
		{:else}
			<MarkdownNodes {doc} nodes={kids(node)} />
		{/if}
	{:else if kind === 'image'}
		<!-- Not loaded: an image URL from a model could carry data out. -->
		{const href = $derived(
			safe_href(node_target(doc, node).src ?? ''),
		)}
		{const alt = $derived(node_plain_text(doc, node))}
		{#if href}
			<a
				{href}
				class="underline underline-offset-4"
				target="_blank"
				rel="noopener noreferrer nofollow"
			>
				{alt || href}
			</a>
		{:else}
			{alt}
		{/if}
	{:else if kind === 'list'}
		{const list = $derived(list_info(doc, node))}
		<svelte:element
			this={list.ordered ? 'ol' : 'ul'}
			start={list.ordered ? list.start : undefined}
			class="grid grid-cols-1 gap-1 ps-5 {list.ordered
				? 'list-decimal'
				: 'list-disc'}"
		>
			<MarkdownNodes {doc} nodes={kids(node)} />
		</svelte:element>
	{:else if kind === 'list_item'}
		{const checked = $derived(task_checked(doc, node))}
		<li class="ps-1 {checked === undefined ? '' : 'list-none'}">
			{#if checked !== undefined}
				<input
					type="checkbox"
					{checked}
					disabled
					class="-ms-5 me-1.5 align-middle"
				/>
			{/if}
			<MarkdownNodes {doc} nodes={kids(node)} />
		</li>
	{:else if kind === 'block_quote'}
		<blockquote
			class="grid grid-cols-1 gap-2 border-s-2 ps-4 text-muted-foreground"
		>
			<MarkdownNodes {doc} nodes={kids(node)} />
		</blockquote>
	{:else if kind === 'code_fence'}
		{const fence = $derived(code_fence(doc, node))}
		{#if fence.language === 'csv' || fence.language === 'tsv'}
			<CsvTable
				text={fence.text}
				delimiter={fence.language === 'tsv' ? '\t' : ','}
			/>
		{:else if fence.language === 'chart'}
			<ChartBlock text={fence.text} />
		{:else if fence.language === 'file'}
			<FileBlock path={fence.text.trim()} />
		{:else}
			<div class="overflow-hidden rounded-lg border">
				<RunCode code={fence.text} language={fence.language} />
			</div>
		{/if}
	{:else if kind === 'table'}
		<div class="overflow-x-auto rounded-lg border">
			<Table.Root>
				<Table.Header>
					{#each rows(node, 'table_header') as row (row)}
						<Table.Row>
							{#each cells(row) as cell (cell)}
								<Table.Head
									class={align_class.get(cell_align(doc, cell))}
								>
									<MarkdownNodes {doc} nodes={kids(cell)} />
								</Table.Head>
							{/each}
						</Table.Row>
					{/each}
				</Table.Header>
				<Table.Body>
					{#each rows(node, 'table_row') as row (row)}
						<Table.Row>
							{#each cells(row) as cell (cell)}
								<Table.Cell
									class="whitespace-normal {align_class.get(
										cell_align(doc, cell),
									) ?? ''}"
								>
									<MarkdownNodes {doc} nodes={kids(cell)} />
								</Table.Cell>
							{/each}
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</div>
	{:else if kind === 'thematic_break'}
		<hr class="border-border" />
	{:else if kind === 'footnote_reference'}
		<sup>{node_target(doc, node).label}</sup>
	{:else if kind === 'footnote_definition'}
		<div class="flex gap-1 text-xs text-muted-foreground">
			<sup>{node_target(doc, node).label}</sup>
			<div class="grid grid-cols-1 gap-2">
				<MarkdownNodes {doc} nodes={kids(node)} />
			</div>
		</div>
	{:else if kind === 'definition'}
		<!-- A link definition: the links that use it carry its URL. -->
	{:else if kind === 'directive_leaf'}
		{const found = $derived(directive(doc, node))}
		{const Directive = $derived(
			found && leaf_directives.get(found.name),
		)}
		{#if found && Directive}
			<Directive {...found} />
		{:else}
			{@render source(node)}
		{/if}
	{:else}
		{@render source(node)}
	{/if}
{/each}
