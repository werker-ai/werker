<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import Archive from '#lib/components/item/archive.svelte';
	import { lifecycle_actions } from '#lib/components/item/lifecycle-actions.js';
	import PageHeader from '#lib/components/page/header.svelte';
	import { parse_time } from '#lib/duration.js';
	import {
		product,
		table_copy,
		workflows_copy,
	} from '#lib/messaging.js';
	import { date_and_time } from '#lib/observability/format.js';
	import {
		create_workflow,
		get_workflows_page,
	} from '#lib/remote/workflows.remote.js';
	import { goto } from '$app/navigation';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import {
		first_page,
		type ListQuery,
		type WorkflowSummary,
	} from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Empty from '@werkerai/ui/empty';

	// One page at a time: the database searches and sorts, so a search
	// finds a workflow on any page.
	let list = $state<ListQuery>(first_page);
	const workflows = $derived(await get_workflows_page(list));

	const columns: Column<WorkflowSummary>[] = [
		{
			key: 'name',
			label: workflows_copy.name,
			text: (workflow) => workflow.name,
			sort: (workflow) => workflow.name.toLowerCase(),
			cell_class: 'max-w-48 truncate font-medium sm:max-w-sm',
		},
		{
			key: 'steps',
			label: workflows_copy.steps,
			text: (workflow) => String(workflow.step_count),
			sort: (workflow) => workflow.step_count,
			class: 'hidden text-end sm:table-cell',
			cell_class: 'tabular-nums',
		},
		{
			key: 'runs',
			label: workflows_copy.runs,
			text: (workflow) => String(workflow.run_count),
			sort: (workflow) => workflow.run_count,
			class: 'text-end',
			cell_class: 'tabular-nums',
		},
		{
			key: 'last_run',
			label: workflows_copy.last_run,
			text: (workflow) =>
				workflow.last_run_at
					? date_and_time(workflow.last_run_at)
					: workflows_copy.never,
			sort: (workflow) =>
				workflow.last_run_at ? Date.parse(workflow.last_run_at) : 0,
			class: 'hidden text-end md:table-cell',
			cell_class: 'text-muted-foreground',
		},
		{
			key: 'updated',
			label: table_copy.updated,
			text: (workflow) =>
				workflow.updated_at ? date_and_time(workflow.updated_at) : '',
			sort: (workflow) =>
				workflow.updated_at ? parse_time(workflow.updated_at) : 0,
			class: 'hidden md:table-cell',
			cell_class: 'text-muted-foreground tabular-nums',
		},
	];

	const row_actions = (workflow: WorkflowSummary): RowAction[] => [
		{
			label: workflows_copy.open,
			icon: ArrowUpRightIcon,
			run: () => goto(`/workflows/${workflow.id}`),
		},
		...lifecycle_actions('workflow', workflow, () =>
			get_workflows_page(list).refresh(),
		),
	];
</script>

<svelte:head>
	<title>{workflows_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={workflows_copy.title}
		description={workflows_copy.description}
	>
		{#snippet actions()}<Archive kind="workflow" />{/snippet}
	</PageHeader>

	<div class="overflow-hidden rounded-xl border bg-card">
		<DataTable
			rows={[...workflows.rows]}
			{columns}
			remote={{
				query: list,
				page: workflows.page,
				total: workflows.total,
				all: workflows.all,
				options: workflows.options,
				onquery: (next) => (list = next),
			}}
			key={(workflow) => workflow.id}
			label={workflows_copy.table_label}
			noun={workflows_copy.search_noun}
			href={(workflow) => `/workflows/${workflow.id}`}
			{row_actions}
		>
			{#snippet actions()}
				<form {...create_workflow}>
					<Button
						type="submit"
						size="sm"
						disabled={create_workflow.pending > 0}
					>
						<PlusIcon />
						{workflows_copy.new_workflow}
					</Button>
				</form>
			{/snippet}
			{#snippet empty()}
				<Empty.Root>
					<Empty.Header>
						<Empty.Description>
							{workflows_copy.empty}
						</Empty.Description>
					</Empty.Header>
				</Empty.Root>
			{/snippet}
		</DataTable>
	</div>
</div>
