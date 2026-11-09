<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import PageHeader from '#lib/components/page-header.svelte';
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { app_copy, product, runs_copy } from '#lib/messaging.js';
	import { get_runs } from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import type { RunSummary } from '@werkerai/domain';

	const data = $derived(await get_runs());

	const kind = (run: RunSummary) =>
		run.is_workflow ? runs_copy.workflow : runs_copy.agent;
	const date_time = (value: string) =>
		new Date(value).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});

	const columns: Column<RunSummary>[] = [
		{
			key: 'kind',
			label: runs_copy.kind,
			text: kind,
			sort: kind,
			filter: kind,
			class: 'hidden sm:table-cell',
			cell_class: 'font-medium',
		},
		{
			key: 'instructions',
			label: runs_copy.instructions,
			text: (run) => run.instructions,
			cell_class:
				'max-w-48 truncate text-muted-foreground sm:max-w-md',
		},
		{
			key: 'status',
			label: runs_copy.status,
			sort: (run) => run.status,
			filter: (run) => run.status,
		},
		{
			key: 'attempts',
			label: runs_copy.attempts,
			sort: (run) => run.attempts,
			text: (run) => String(run.attempts),
			class: 'hidden text-end md:table-cell',
			cell_class: 'tabular-nums',
		},
		{
			key: 'queued',
			label: runs_copy.queued,
			sort: (run) => Date.parse(run.queued_at),
			text: (run) => date_time(run.queued_at),
			class: 'hidden text-end sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
	];

	const row_actions = (run: RunSummary): RowAction[] => [
		{ label: runs_copy.open, run: () => goto(`/runs/${run.id}`) },
		{
			label: runs_copy.open_new_tab,
			run: () => window.open(`/runs/${run.id}`, '_blank', 'noopener'),
		},
		{
			label: runs_copy.run_again,
			run: () =>
				goto(`/new?q=${encodeURIComponent(run.instructions)}`),
		},
		{
			label: runs_copy.copy_id,
			run: () => navigator.clipboard.writeText(run.id),
		},
	];
</script>

<svelte:head>
	<title>{runs_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={runs_copy.title}
		description={data.tenant_name}
	/>

	<div class="overflow-hidden rounded-xl border bg-card">
		<DataTable
			rows={[...data.runs]}
			{columns}
			key={(run) => run.id}
			label={runs_copy.table_label}
			noun={runs_copy.search_noun}
			href={(run) => `/runs/${run.id}`}
			{row_actions}
		>
			{#snippet cell(run, column)}
				{#if column === 'status'}
					<RunStatusBadge status={run.status} />
				{/if}
			{/snippet}
			{#snippet actions()}
				<Button size="sm" href="/new">
					<PlusIcon />
					{app_copy.new}
				</Button>
			{/snippet}
			{#snippet empty()}
				<Empty.Root>
					<Empty.Header>
						<Empty.Description>{runs_copy.empty}</Empty.Description>
					</Empty.Header>
				</Empty.Root>
			{/snippet}
		</DataTable>
	</div>
</div>
