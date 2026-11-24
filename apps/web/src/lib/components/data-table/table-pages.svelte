<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { table_copy } from '#lib/messaging.js';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import ChevronsLeftIcon from '@lucide/svelte/icons/chevrons-left';
	import ChevronsRightIcon from '@lucide/svelte/icons/chevrons-right';
	import {
		list_page_sizes,
		type ListPageSize,
	} from '@werkerai/domain';

	/** Under a table: how many rows a page holds, and moving between pages. */
	let {
		page,
		pages,
		page_size,
		total,
		noun,
		onpage,
		onsize,
	}: {
		/** From 0. */
		page: number;
		pages: number;
		page_size: ListPageSize;
		/** Rows on every page. */
		total: number;
		/** What a row is, plural. */
		noun: string;
		onpage: (page: number) => void;
		onsize: (size: ListPageSize) => void;
	} = $props();

	const first = $derived(total ? page * page_size + 1 : 0);
	const last = $derived(Math.min((page + 1) * page_size, total));

	const steps = $derived([
		{
			label: table_copy.first_page,
			icon: ChevronsLeftIcon,
			to: 0,
			disabled: page === 0,
		},
		{
			label: table_copy.previous_page,
			icon: ChevronLeftIcon,
			to: page - 1,
			disabled: page === 0,
		},
		{
			label: table_copy.next_page,
			icon: ChevronRightIcon,
			to: page + 1,
			disabled: page >= pages - 1,
		},
		{
			label: table_copy.last_page,
			icon: ChevronsRightIcon,
			to: pages - 1,
			disabled: page >= pages - 1,
		},
	]);
</script>

<div
	class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-2 py-2 text-xs text-muted-foreground"
>
	<div class="flex items-center gap-2">
		<span aria-hidden="true">{table_copy.rows_per_page}</span>
		<Select.Root
			type="single"
			value={String(page_size)}
			onValueChange={(next) => {
				const size = list_page_sizes.find(
					(option) => String(option) === next,
				);

				if (size) onsize(size);
			}}
		>
			<Select.Trigger
				size="sm"
				class="h-7 gap-1 px-2 text-xs text-foreground"
				aria-label={table_copy.rows_per_page}
			>
				{page_size}
			</Select.Trigger>
			<Select.Content align="start">
				{#each list_page_sizes as size (size)}
					<Select.Item value={String(size)} label={String(size)} />
				{/each}
			</Select.Content>
		</Select.Root>
	</div>
	<div class="flex items-center gap-1">
		<span role="status" class="pe-1 tabular-nums">
			{table_copy.rows_shown(first, last, total, noun)}
		</span>
		{#each steps as step (step.label)}
			<Button
				variant="ghost"
				size="icon"
				class="size-7"
				aria-label={step.label}
				title={step.label}
				disabled={step.disabled}
				onclick={() => onpage(step.to)}
			>
				<step.icon aria-hidden="true" />
			</Button>
		{/each}
	</div>
</div>
