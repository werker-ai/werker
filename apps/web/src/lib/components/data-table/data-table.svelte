<script lang="ts" generics="Row">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import * as ContextMenu from '#lib/components/ui/context-menu/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { table_copy } from '#lib/messaging.js';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
	import SearchIcon from '@lucide/svelte/icons/search';
	import {
		first_page,
		list_page_sizes,
		type ListOption,
		type ListQuery,
	} from '@werkerai/domain';
	import type { Snippet } from 'svelte';
	import ColumnFilter from './column-filter.svelte';
	import ConfirmAction from './confirm-action.svelte';
	import ContextItems from './context-items.svelte';
	import {
		filter_options,
		filter_rows,
		search_rows,
	} from './filter.js';
	import { open_row } from './open-row.js';
	import RowMenu from './row-menu.svelte';
	import SelectionBar from './selection-bar.svelte';
	import { RowSelection } from './selection.svelte.js';
	import { sort_rows } from './sort.js';
	import TablePages from './table-pages.svelte';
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
		 * For a list too long to load whole: `rows` is one page, and the
		 * server searches, filters and sorts, so a search finds rows on
		 * any page. The page holds the query and reads again when the
		 * table changes it. Without this the table does it all itself, on
		 * the rows it was given.
		 */
		remote?: {
			query: ListQuery;
			/** The page `rows` is, which may be earlier than the one asked for. */
			page: number;
			/** Rows matching the search and filters, on every page. */
			total: number;
			/** Every row, whatever the search and filters. */
			all: number;
			/** Per filterable column key, the values to offer. */
			options: Readonly<Record<string, readonly ListOption[]>>;
			onquery: (query: ListQuery) => void;
		};
	} = $props();

	// Search, filters, order and page. Unsorted keeps the order rows
	// arrive in: newest first, or best match.
	let local = $state<ListQuery>(first_page);
	const query = $derived(remote ? remote.query : local);

	const change = (patch: Partial<ListQuery>) => {
		const next = { ...query, ...patch };

		if (remote) remote.onquery(next);
		else local = next;
	};

	// What is typed. A list paged by the server is asked once typing
	// pauses, not on every key.
	let search = $state('');
	let typing: ReturnType<typeof setTimeout> | undefined;

	const type = (term: string) => {
		search = term;
		clearTimeout(typing);

		if (remote)
			typing = setTimeout(
				() => change({ search: term.trim(), page: 0 }),
				250,
			);
		else change({ search: term, page: 0 });
	};

	const filtered = $derived(
		remote
			? rows
			: search_rows(
					filter_rows(rows, columns, query.filters),
					columns,
					query.search,
				),
	);

	const total = $derived(remote ? remote.total : filtered.length);
	const all = $derived(remote ? remote.all : rows.length);

	const filtering = $derived(
		search.trim() !== '' ||
			Object.values(query.filters).some((chosen) => chosen.length),
	);

	const last_page = $derived(
		Math.max(Math.ceil(total / query.page_size) - 1, 0),
	);

	// Never past the end: rows can go while a later page is shown.
	const page = $derived(
		Math.min(remote ? remote.page : query.page, last_page),
	);

	const shown = $derived(
		remote
			? rows
			: sort_rows(
					filtered,
					columns.find((column) => column.key === query.sort?.key),
					query.sort?.direction ?? 'ascending',
				).slice(page * query.page_size, (page + 1) * query.page_size),
	);

	// Ascending, then descending, then back to arrival order.
	const toggle = (column: Column<Row>) => {
		const sort = query.sort;

		if (sort?.key !== column.key)
			change({
				page: 0,
				sort: { key: column.key, direction: 'ascending' },
			});
		else if (sort.direction === 'ascending')
			change({
				page: 0,
				sort: { key: column.key, direction: 'descending' },
			});
		else change({ page: 0, sort: null });
	};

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
			value={search}
			oninput={(event) => type(event.currentTarget.value)}
			class="h-8 pl-8"
		/>
	</div>
	{#each columns.filter((column) => column.filter) as column (column.key)}
		<ColumnFilter
			label={column.filter_label ?? column.label}
			options={remote
				? (remote.options[column.key] ?? [])
				: filter_options(rows, column)}
			chosen={query.filters[column.key] ?? []}
			text={column.filter_text}
			onchange={(chosen) =>
				change({
					page: 0,
					filters: { ...query.filters, [column.key]: chosen },
				})}
		/>
	{/each}
	<span role="status" class="text-xs text-muted-foreground">
		{table_copy.count(total, all, noun)}
	</span>
	{#if filtering}
		<Button
			variant="ghost"
			size="sm"
			class="h-7"
			onclick={() => {
				search = '';
				clearTimeout(typing);
				change({ search: '', filters: {}, page: 0 });
			}}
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
						checked={selection.all(shown)}
						indeterminate={!selection.all(shown) &&
							selection.some(shown)}
						onCheckedChange={(on) => selection.set(shown, on)}
					/>
				</Table.Head>
			{/if}
			{#each columns as column (column.key)}
				{@const direction =
					query.sort?.key === column.key
						? query.sort.direction
						: undefined}
				<Table.Head class={column.class} aria-sort={direction}>
					{#if column.hide_label}
						<span class="sr-only">{column.label}</span>
					{:else if column.sort}
						<Button
							variant="ghost"
							size="sm"
							class="-mx-2 h-7 px-2 font-medium"
							onclick={() => toggle(column)}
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
		{#each shown as row (key(row))}
			{#if row_actions}
				{@const menu = row_actions(row)}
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
					colspan={columns.length +
						(row_actions ? 1 : 0) +
						(bulk_actions ? 1 : 0)}
					class="py-6 text-center text-muted-foreground"
				>
					{#if !all && empty}
						{@render empty()}
					{:else}
						{table_copy.no_match(noun)}
					{/if}
				</Table.Cell>
			</Table.Row>
		{/each}
	</Table.Body>
</Table.Root>
{#if all > list_page_sizes[0]}
	<TablePages
		{page}
		pages={last_page + 1}
		page_size={query.page_size}
		{total}
		{noun}
		onpage={(next) => change({ page: next })}
		onsize={(size) => change({ page_size: size, page: 0 })}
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
		onclick={(event) => open(event, row)}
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
		{#each columns as column (column.key)}
			<Table.Cell class={[column.class, column.cell_class]}>
				{#if column.text}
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
{/snippet}

<ConfirmAction bind:confirming />
