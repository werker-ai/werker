<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import PageHeader from '#lib/components/page-header.svelte';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { parse_time } from '#lib/duration.js';
	import { files_copy, product } from '#lib/messaging.js';
	import { run_title } from '#lib/run-feed.js';
	import { format_bytes } from '#lib/run-files.js';
	import { get_files_page } from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import {
		first_page,
		type ListQuery,
		type TenantFile,
	} from '@werkerai/domain';

	// One page at a time: the database searches, filters and sorts, so
	// a search finds a file on any page.
	let list = $state<ListQuery>(first_page);
	const files = $derived(await get_files_page(list));

	const file_href = (file: TenantFile) =>
		`/runs/${file.run_id}/files/${file.id}`;

	const run_name = (file: TenantFile) =>
		run_title({
			workflow_name: file.run_name,
			agent_name: null,
			instructions: file.run_instructions,
		});

	const date_time = (value: string) =>
		new Date(parse_time(value)).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});

	const columns: Column<TenantFile>[] = [
		{
			key: 'name',
			label: files_copy.name,
			text: (file) => file.name,
			sort: (file) => file.name.toLowerCase(),
			cell_class: 'max-w-56 truncate font-medium',
		},
		{
			key: 'run',
			label: files_copy.run,
			text: run_name,
			sort: (file) => run_name(file).toLowerCase(),
			class: 'hidden sm:table-cell',
			cell_class: 'max-w-64 truncate text-muted-foreground',
		},
		{
			key: 'step',
			label: files_copy.step,
			text: (file) => file.step_name ?? '',
			class: 'hidden lg:table-cell',
			cell_class: 'max-w-48 truncate text-muted-foreground',
		},
		{
			key: 'type',
			label: files_copy.type,
			text: (file) => file.media_type,
			sort: (file) => file.media_type,
			filter: (file) => file.media_type,
			class: 'hidden md:table-cell',
			cell_class: 'font-mono text-xs text-muted-foreground',
		},
		{
			key: 'size',
			label: files_copy.size,
			text: (file) => format_bytes(file.size),
			sort: (file) => file.size,
			class: 'text-end',
			cell_class: 'tabular-nums',
		},
		{
			key: 'created',
			label: files_copy.created,
			text: (file) => date_time(file.created_at),
			sort: (file) => parse_time(file.created_at),
			class: 'hidden text-end sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
	];

	const row_actions = (file: TenantFile): RowAction[] => [
		{
			label: files_copy.open,
			icon: ExternalLinkIcon,
			run: () => {
				window.open(file_href(file), '_blank', 'noopener');
			},
		},
		{
			label: files_copy.download,
			icon: DownloadIcon,
			run: () => {
				window.open(`${file_href(file)}?download`, '_self');
			},
		},
		{
			label: files_copy.open_run,
			icon: ArrowUpRightIcon,
			run: () => goto(`/runs/${file.run_id}`),
		},
	];
</script>

<svelte:head>
	<title>{files_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={files_copy.title}
		description={files_copy.description}
	/>

	<div class="overflow-hidden rounded-xl border bg-card">
		<DataTable
			rows={[...files.rows]}
			{columns}
			remote={{
				query: list,
				page: files.page,
				total: files.total,
				all: files.all,
				options: files.options,
				onquery: (next) => (list = next),
			}}
			key={(file) => file.id}
			label={files_copy.table_label}
			noun={files_copy.search_noun}
			href={(file) => `/runs/${file.run_id}`}
			{row_actions}
		>
			{#snippet empty()}
				<Empty.Root>
					<Empty.Header>
						<Empty.Description>{files_copy.empty}</Empty.Description>
					</Empty.Header>
				</Empty.Root>
			{/snippet}
		</DataTable>
	</div>
</div>
