<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import Archive from '#lib/components/item/archive.svelte';
	import { lifecycle_actions } from '#lib/components/item/lifecycle-actions.js';
	import { agent_line } from '#lib/components/item/purpose-line.js';
	import PageHeader from '#lib/components/page/header.svelte';
	import { parse_time } from '#lib/duration.js';
	import {
		agents_copy,
		item_copy,
		product,
		table_copy,
	} from '#lib/messaging.js';
	import { date_and_time } from '#lib/observability/format.js';
	import { get_agents_page } from '#lib/remote/workflows.remote.js';
	import { goto } from '$app/navigation';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import {
		first_page,
		type AgentSummary,
		type ListQuery,
	} from '@werkerai/domain';
	import * as Empty from '@werkerai/ui/empty';

	// One page at a time: the database searches and sorts, so a search
	// finds an agent on any page.
	let list = $state<ListQuery>(first_page);
	const agents = $derived(await get_agents_page(list));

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
			label: item_copy.what_it_does,
			text: (agent) => agent_line(agent.instructions, agent.task),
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
		{
			key: 'updated',
			label: table_copy.updated,
			text: (agent) =>
				agent.updated_at ? date_and_time(agent.updated_at) : '',
			sort: (agent) =>
				agent.updated_at ? parse_time(agent.updated_at) : 0,
			class: 'hidden md:table-cell',
			cell_class: 'text-muted-foreground tabular-nums',
		},
	];

	const row_actions = (agent: AgentSummary): RowAction[] => [
		{
			label: agents_copy.open,
			icon: ArrowUpRightIcon,
			run: () => goto(`/agents/${agent.id}`),
		},
		...lifecycle_actions('agent', agent, () =>
			get_agents_page(list).refresh(),
		),
	];
</script>

<svelte:head>
	<title>{agents_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={agents_copy.title}
		description={agents_copy.description}
	>
		{#snippet actions()}<Archive kind="agent" />{/snippet}
	</PageHeader>

	<div class="overflow-hidden rounded-xl border bg-card">
		<DataTable
			rows={[...agents.rows]}
			{columns}
			remote={{
				query: list,
				page: agents.page,
				total: agents.total,
				all: agents.all,
				options: agents.options,
				onquery: (next) => (list = next),
			}}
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
