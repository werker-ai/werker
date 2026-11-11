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
	import type { Snippet } from 'svelte';
	import ColumnFilter from './column-filter.svelte';
	import ConfirmAction from './confirm-action.svelte';
	import ContextItems from './context-items.svelte';
	import {
		filter_options,
		filter_rows,
		search_rows,
		type Filters,
	} from './filter.js';
	import { open_row } from './open-row.js';
	import RowMenu from './row-menu.svelte';
	import SelectionBar from './selection-bar.svelte';
	import { RowSelection } from './selection.svelte.js';
	import { sort_rows } from './sort.js';
	import type { Column, RowAction, SortDirection } from './types.js';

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
	} = $props();

	// Unsorted keeps the order rows arrive in: newest first, or best match.
	let sorted_by = $state<{ key: string; direction: SortDirection }>();
	let filters = $state<Filters>({});
	let search = $state('');

	const filtered = $derived(
		search_rows(filter_rows(rows, columns, filters), columns, search),
	);

	const filtering = $derived(filtered.length !== rows.length);

	const shown = $derived(
		sort_rows(
			filtered,
			columns.find((column) => column.key === sorted_by?.key),
			sorted_by?.direction ?? 'ascending',
		),
	);

	// Ascending, then descending, then back to arrival order.
	const toggle = (column: Column<Row>) => {
		if (sorted_by?.key !== column.key)
			sorted_by = { key: column.key, direction: 'ascending' };
		else if (sorted_by.direction === 'ascending')
			sorted_by = { key: column.key, direction: 'descending' };
		else sorted_by = undefined;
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
			bind:value={search}
			class="h-8 pl-8"
		/>
	</div>
	{#each columns.filter((column) => column.filter) as column (column.key)}
		<ColumnFilter
			label={column.filter_label ?? column.label}
			options={filter_options(rows, column)}
			chosen={filters[column.key] ?? []}
			onchange={(chosen) =>
				(filters = { ...filters, [column.key]: chosen })}
		/>
	{/each}
	<span role="status" class="text-xs text-muted-foreground">
		{table_copy.count(filtered.length, rows.length, noun)}
	</span>
	{#if filtering}
		<Button
			variant="ghost"
			size="sm"
			class="h-7"
			onclick={() => {
				filters = {};
				search = '';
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
					sorted_by?.key === column.key
						? sorted_by.direction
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
					{#if !rows.length && empty}
						{@render empty()}
					{:else}
						{table_copy.no_match(noun)}
					{/if}
				</Table.Cell>
			</Table.Row>
		{/each}
	</Table.Body>
</Table.Root>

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
