<script lang="ts" generics="Row">
	import { table_copy } from '#lib/messaging.js';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { list_page_sizes, type ListQuery } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import { Checkbox } from '@werkerai/ui/checkbox';
	import * as ContextMenu from '@werkerai/ui/context-menu';
	import { Input } from '@werkerai/ui/input';
	import * as Table from '@werkerai/ui/table';
	import type { Snippet } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import ColumnFilter from './column-filter.svelte';
	import ConfirmAction from './confirm-action.svelte';
	import ContextItems from './context-items.svelte';
	import { filter_options } from './filter.js';
	import {
		cancel_preload,
		open_row,
		preload_row,
	} from './open-row.js';
	import RowMenu from './row-menu.svelte';
	import SelectionBar from './selection-bar.svelte';
	import { RowSelection } from './selection.svelte.js';
	import TablePages from './table-pages.svelte';
	import {
		TableQuery,
		type RemoteList,
	} from './table-query.svelte.js';
	import type { Column, RowAction } from './types.js';

	let {
		rows,
		columns,
		key,
		label,
		noun,
		href,
		cell,
		actions,
		row_actions,
		bulk_actions,
		row_label,
		empty,
		detail,
		filters,
		remote,
	}: {
		rows: Row[];
		columns: Column<Row>[];
		key: (row: Row) => string;
		/** Names the table for screen readers. */
		label: string;
		/** What a row is, plural, for "3 of 12 jobs". */
		noun: string;
		/** Where clicking a row goes. */
		href?: (row: Row) => string;
		/** Renders the cells of columns without `text`, by column key. */
		cell?: Snippet<[Row, string]>;
		/** Toolbar controls on the right, such as adding rows. */
		actions?: Snippet;
		/** A row's right-click menu, also behind a button in the last column. */
		row_actions?: (row: Row) => RowAction[];
		/**
		 * Actions on the selected rows, in the toolbar and in a selected
		 * row's right-click menu. Rows get checkboxes when this is set.
		 */
		bulk_actions?: (rows: Row[]) => RowAction[];
		/** Names a row's checkbox for screen readers. */
		row_label?: (row: Row) => string;
		/** Shown in the body when there are no rows at all. */
		empty?: Snippet;
		/**
		 * What a row holds, shown under it when its first cell's button
		 * opens it. Rows get that button when this is set.
		 */
		detail?: Snippet<[Row]>;
		/**
		 * Filter values chosen to start with, per column key, for a table
		 * given every row. Clearing the filters shows the rest.
		 */
		filters?: ListQuery['filters'];
		/**
		 * For a list too long to load whole: `rows` is one page, and the
		 * server searches, filters and sorts, so a search finds rows on
		 * any page. The page holds the query and reads again when the
		 * table changes it. Without this the table does it all itself, on
		 * the rows it was given.
		 */
		remote?: RemoteList;
	} = $props();

	// Search, filters, order and page, and the rows they leave to show.
	const list = new TableQuery(() => ({
		rows,
		columns,
		remote,
		filters,
	}));

	const selection = new RowSelection((row: Row) => key(row));

	// Rows that left (deleted, or gone on reload) drop out of the selection.
	const chosen = $derived(selection.of(rows));

	const chosen_actions = $derived(
		bulk_actions && chosen.length
			? selection.clearing(bulk_actions(chosen))
			: [],
	);

	// Right-clicking one of several selected rows acts on all of them.
	const menu_for = (row: Row, menu: RowAction[]) =>
		chosen.length > 1 && selection.has(row) ? chosen_actions : menu;

	// Rows whose detail is open, by key.
	const opened = new SvelteSet<string>();

	const toggle_detail = (row: Row) => {
		const id = key(row);

		if (!opened.delete(id)) opened.add(id);
	};

	const column_count = $derived(
		columns.length +
			(row_actions ? 1 : 0) +
			(bulk_actions ? 1 : 0) +
			(detail ? 1 : 0),
	);

	let confirming = $state<RowAction>();

	const pick = (action: RowAction) => {
		if (action.confirm) confirming = action;
		else void action.run?.();
	};

	const open = (event: MouseEvent, row: Row) =>
		href && open_row(event, href(row));
</script>

<div
	class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-2 py-2"
>
	<div class="relative w-full sm:w-72">
		<SearchIcon
			class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
			aria-hidden="true"
		/>
		<Input
			type="search"
			aria-label={table_copy.search(noun)}
			placeholder={table_copy.search(noun)}
			value={list.search}
			oninput={(event) => list.type(event.currentTarget.value)}
			class="h-8 pl-8"
		/>
	</div>
	{#each
		columns.filter((column) => column.filter) as column (column.key)
	}
		<ColumnFilter
			label={column.filter_label ?? column.label}
			options={
				remote
					? (remote.options[column.key] ?? [])
					: filter_options(rows, column)
			}
			chosen={list.query.filters[column.key] ?? []}
			text={column.filter_text}
			onchange={(chosen) =>
				list.change({
					page: 0,
					filters: { ...list.query.filters, [column.key]: chosen },
				})
			}
		/>
	{/each}
	<span role="status" class="text-xs text-muted-foreground">
		{table_copy.count(list.total, list.all, noun)}
	</span>
	{#if list.filtering}
		<Button
			variant="ghost"
			size="sm"
			class="h-7"
			onclick={list.clear}
		>
			{table_copy.clear}
		</Button>
	{/if}
	<SelectionBar
		count={chosen.length}
		actions={chosen_actions}
		onpick={pick}
		onclear={() => selection.clear()}
	/>
	{#if actions}
		<div class="ml-auto flex flex-wrap items-center gap-2">
			{@render actions()}
		</div>
	{/if}
</div>
<Table.Root aria-label={label}>
	<Table.Header>
		<Table.Row>
			{#if bulk_actions}
				<Table.Head class="w-8 pr-0">
					<Checkbox
						aria-label={table_copy.select_all(noun)}
						checked={selection.all(list.shown)}
						indeterminate={
							!selection.all(list.shown) && selection.some(list.shown)
						}
						onCheckedChange={(on) => selection.set(list.shown, on)}
					/>
				</Table.Head>
			{/if}
			{#if detail}
				<Table.Head class="w-8 pr-0">
					<span class="sr-only">{table_copy.details}</span>
				</Table.Head>
			{/if}
			{#each columns as column (column.key)}
				{const direction = $derived(
					list.query.sort?.key === column.key
						? list.query.sort.direction
						: undefined,
				)}
				<Table.Head class={column.class} aria-sort={direction}>
					{#if column.hide_label}
						<span class="sr-only">{column.label}</span>
					{:else if column.sort}
						<Button
							variant="ghost"
							size="sm"
							class="-mx-2 h-7 px-2 font-medium"
							onclick={() => list.toggle(column)}
						>
							{column.label}
							{#if direction === 'ascending'}
								<ArrowUpIcon aria-hidden="true" />
							{:else if direction === 'descending'}
								<ArrowDownIcon aria-hidden="true" />
							{:else}
								<ChevronsUpDownIcon
									aria-hidden="true"
									class="text-muted-foreground"
								/>
							{/if}
						</Button>
					{:else}
						{column.label}
					{/if}
				</Table.Head>
			{/each}
			{#if row_actions}
				<Table.Head class="w-10">
					<span class="sr-only">{table_copy.actions}</span>
				</Table.Head>
			{/if}
		</Table.Row>
	</Table.Header>
	<Table.Body>
		{#each list.shown as row (key(row))}
			{#if row_actions}
				{const menu = $derived(row_actions(row))}
				<ContextMenu.Root>
					<ContextMenu.Trigger>
						{#snippet child({ props })}
							{@render table_row(row, props, menu)}
						{/snippet}
					</ContextMenu.Trigger>
					<ContextMenu.Content>
						<ContextItems
							actions={menu_for(row, menu)}
							onpick={pick}
						/>
					</ContextMenu.Content>
				</ContextMenu.Root>
			{:else}
				{@render table_row(row, {}, [])}
			{/if}
		{:else}
			<Table.Row>
				<Table.Cell
					colspan={column_count}
					class="py-6 text-center text-muted-foreground"
				>
					{#if !list.all && empty}
						{@render empty()}
					{:else}
						{table_copy.no_match(noun)}
					{/if}
				</Table.Cell>
			</Table.Row>
		{/each}
	</Table.Body>
</Table.Root>
{#if list.all > list_page_sizes[0]}
	<TablePages
		page={list.page}
		pages={list.last_page + 1}
		page_size={list.query.page_size}
		total={list.total}
		{noun}
		onpage={(next) => list.change({ page: next })}
		onsize={(size) => list.change({ page_size: size, page: 0 })}
	/>
{/if}

{#snippet table_row(
	row: Row,
	props: Record<string, unknown>,
	menu: RowAction[],
)}
	<Table.Row
		{...props}
		class={[href && 'cursor-pointer']}
		data-opens={href?.(row)}
		onclick={(event) => open(event, row)}
		onpointerenter={() => href && preload_row(href(row))}
		onpointerleave={cancel_preload}
	>
		{#if bulk_actions}
			<Table.Cell class="w-8 pr-0" data-select>
				<Checkbox
					aria-label={table_copy.select(row_label?.(row) ?? 'row')}
					checked={selection.has(row)}
					onCheckedChange={(on) => selection.set([row], on)}
				/>
			</Table.Cell>
		{/if}
		{#if detail}
			<Table.Cell class="w-8 pr-0">
				<Button
					variant="ghost"
					size="icon"
					class="size-7"
					aria-expanded={opened.has(key(row))}
					aria-label={table_copy.show_details(
						row_label?.(row) ?? 'row',
					)}
					onclick={() => toggle_detail(row)}
				>
					<ChevronRightIcon
						aria-hidden="true"
						class={[
							'transition-transform',
							opened.has(key(row)) && 'rotate-90',
						]}
					/>
				</Button>
			</Table.Cell>
		{/if}
		{#each columns as column (column.key)}
			<Table.Cell class={[column.class, column.cell_class]}>
				{#if column.text && column.key === 'name'}
					<span data-motion-name>{column.text(row)}</span>
				{:else if column.text}
					{column.text(row)}
				{:else}
					{@render cell?.(row, column.key)}
				{/if}
			</Table.Cell>
		{/each}
		{#if menu.length}
			<Table.Cell class="w-10 text-right">
				<RowMenu
					actions={menu}
					label={table_copy.more_actions}
					onpick={pick}
				/>
			</Table.Cell>
		{/if}
	</Table.Row>
	{#if detail && opened.has(key(row))}
		<Table.Row class="bg-muted/30 hover:bg-muted/30">
			<Table.Cell
				colspan={column_count}
				class="p-4 whitespace-normal"
			>
				{@render detail(row)}
			</Table.Cell>
		</Table.Row>
	{/if}
{/snippet}

<ConfirmAction bind:confirming />
