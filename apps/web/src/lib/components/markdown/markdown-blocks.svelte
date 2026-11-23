<script lang="ts">
	import RunCode from '#lib/components/run/run-code.svelte';
	import * as Table from '#lib/components/ui/table/index.js';
	import type { Token, Tokens } from 'marked';
	import ChartBlock from './chart-block.svelte';
	import CsvTable from './csv-table.svelte';
	import FileBlock from './file-block.svelte';
	import MarkdownBlocks from './markdown-blocks.svelte';
	import MarkdownInline from './markdown-inline.svelte';

	let { tokens }: { tokens: readonly Token[] } = $props();

	const heading_class = new Map([
		[1, 'text-xl font-semibold tracking-tight'],
		[2, 'text-lg font-semibold tracking-tight'],
		[3, 'text-base font-semibold'],
	]);

	const align_classes = new Map([
		['right', 'text-end'],
		['center', 'text-center'],
	]);

	const align_class = (align: Tokens.TableCell['align']) =>
		(align && align_classes.get(align)) ?? '';

	// Fenced code in languages the highlighter knows; others stay plain.
	// Child tokens; marked's generic token type hides them otherwise.
	const kids = (token: Token): Token[] =>
		'tokens' in token && Array.isArray(token.tokens)
			? token.tokens
			: [];

	const code_language = (lang: string | undefined) =>
		lang?.trim().split(/\s/)[0]?.toLowerCase() || 'text';
</script>

{#each tokens as token, index (index)}
	{#if token.type === 'heading'}
		<svelte:element
			this={`h${Math.min(token.depth + 1, 6)}`}
			class="mt-2 {heading_class.get(token.depth) ?? 'font-semibold'}"
		>
			<MarkdownInline tokens={kids(token)} />
		</svelte:element>
	{:else if token.type === 'paragraph'}
		<p><MarkdownInline tokens={kids(token)} /></p>
	{:else if token.type === 'list'}
		{@const list = token as Tokens.List}
		<svelte:element
			this={list.ordered ? 'ol' : 'ul'}
			start={list.ordered && token.start !== ''
				? token.start
				: undefined}
			class="grid grid-cols-1 gap-1 ps-5 {list.ordered
				? 'list-decimal'
				: 'list-disc'}"
		>
			{#each list.items as item, item_index (item_index)}
				<li class="ps-1 {item.task ? 'list-none' : ''}">
					{#if item.task}
						<input
							type="checkbox"
							checked={item.checked}
							disabled
							class="-ms-5 me-1.5 align-middle"
						/>
					{/if}
					<MarkdownBlocks
						tokens={item.tokens.filter(
							(child: Token) => child.type !== 'checkbox',
						)}
					/>
				</li>
			{/each}
		</svelte:element>
	{:else if token.type === 'blockquote'}
		<blockquote
			class="grid grid-cols-1 gap-2 border-s-2 ps-4 text-muted-foreground"
		>
			<MarkdownBlocks tokens={kids(token)} />
		</blockquote>
	{:else if token.type === 'code'}
		{@const language = code_language(token.lang)}
		{#if language === 'csv' || language === 'tsv'}
			<CsvTable
				text={token.text}
				delimiter={language === 'tsv' ? '\t' : ','}
			/>
		{:else if language === 'chart'}
			<ChartBlock text={token.text} />
		{:else if language === 'file'}
			<FileBlock path={token.text.trim()} />
		{:else}
			<div class="overflow-hidden rounded-lg border">
				<RunCode code={token.text} {language} />
			</div>
		{/if}
	{:else if token.type === 'table'}
		<div class="overflow-x-auto rounded-lg border">
			<Table.Root>
				<Table.Header>
					<Table.Row>
						{#each token.header as cell, cell_index (cell_index)}
							<Table.Head class={align_class(cell.align)}>
								<MarkdownInline tokens={cell.tokens} />
							</Table.Head>
						{/each}
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each token.rows as row, row_index (row_index)}
						<Table.Row>
							{#each row as cell, cell_index (cell_index)}
								<Table.Cell
									class="whitespace-normal {align_class(cell.align)}"
								>
									<MarkdownInline tokens={cell.tokens} />
								</Table.Cell>
							{/each}
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</div>
	{:else if token.type === 'hr'}
		<hr class="border-border" />
	{:else if token.type === 'space' || token.type === 'def'}
		<!-- Spacing between blocks and link definitions: nothing to show. -->
	{:else if token.type === 'text'}
		<p>
			{#if 'tokens' in token && token.tokens}
				<MarkdownInline tokens={token.tokens} />
			{:else}
				{token.text}
			{/if}
		</p>
	{:else}
		<!-- Raw HTML and anything else shows as its source text. -->
		<p class="whitespace-pre-wrap">{token.raw}</p>
	{/if}
{/each}
