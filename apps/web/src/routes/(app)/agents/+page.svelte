<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import PageHeader from '#lib/components/page-header.svelte';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { agents_copy, product } from '#lib/messaging.js';
	import { get_agents } from '#lib/workflows.remote.js';
	import { goto } from '$app/navigation';
	import type { AgentSummary } from '@werkerai/domain';

	const agents = $derived(await get_agents());

	const columns: Column<AgentSummary>[] = [
		{
			key: 'name',
			label: agents_copy.name,
			text: (agent) => agent.name,
			sort: (agent) => agent.name.toLowerCase(),
			cell_class: 'font-medium',
		},
		{
			key: 'instructions',
			label: agents_copy.instructions,
			text: (agent) => agent.instructions,
			class: 'hidden sm:table-cell',
			cell_class: 'max-w-md truncate text-muted-foreground',
		},
		{
			key: 'workflows',
			label: agents_copy.workflows,
			text: (agent) => String(agent.workflow_count),
			sort: (agent) => agent.workflow_count,
			class: 'text-end',
			cell_class: 'tabular-nums',
		},
	];

	const row_actions = (agent: AgentSummary): RowAction[] => [
		{
			label: agents_copy.open,
			run: () => goto(`/agents/${agent.id}`),
		},
	];
</script>

<svelte:head>
	<title>{agents_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={agents_copy.title}
		description={agents_copy.description}
	/>

	<div class="overflow-hidden rounded-xl border bg-card">
		<DataTable
			rows={[...agents]}
			{columns}
			key={(agent) => agent.id}
			label={agents_copy.table_label}
			noun={agents_copy.search_noun}
			href={(agent) => `/agents/${agent.id}`}
			{row_actions}
		>
			{#snippet empty()}
				<Empty.Root>
					<Empty.Header>
						<Empty.Description>{agents_copy.empty}</Empty.Description>
					</Empty.Header>
				</Empty.Root>
			{/snippet}
		</DataTable>
	</div>
</div>
