<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { product, workflows_copy } from '#lib/messaging.js';
	import {
		create_workflow,
		get_workflows,
	} from '#lib/workflows.remote.js';
	import { goto } from '$app/navigation';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import type { WorkflowSummary } from '@werkerai/domain';

	const workflows = $derived(await get_workflows());

	const date_time = (value: string) =>
		new Date(value).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});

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
					? date_time(workflow.last_run_at)
					: workflows_copy.never,
			sort: (workflow) =>
				workflow.last_run_at ? Date.parse(workflow.last_run_at) : 0,
			class: 'hidden text-end md:table-cell',
			cell_class: 'text-muted-foreground',
		},
	];

	const row_actions = (workflow: WorkflowSummary): RowAction[] => [
		{
			label: workflows_copy.open,
			run: () => goto(`/workflows/${workflow.id}`),
		},
	];
</script>

<svelte:head>
	<title>{workflows_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={workflows_copy.title}
		description={workflows_copy.description}
	/>

	<div class="overflow-hidden rounded-xl border bg-card">
		<DataTable
			rows={[...workflows]}
			{columns}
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
