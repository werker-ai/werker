<!-- Werker: what work cost, a row per workflow, factory and agent, each opening to where its money went. -->
<script lang="ts">
	import {
		DataTable,
		type Column,
	} from '#lib/components/data-table/index.js';
	import Hint from '#lib/components/hint.svelte';
	import CostDetail from '#lib/components/observability/costs/detail.svelte';
	import {
		calls,
		part_text,
		priced,
		row_name,
		seconds,
	} from '#lib/components/observability/costs/parts.js';
	import StatTile from '#lib/components/observability/stat-tile.svelte';
	import { metrics_copy as copy } from '#lib/messaging.js';
	import { money } from '#lib/observability/format.js';
	import { get_cost_rows } from '#lib/remote/observability.remote.js';
	import type {
		CostKind,
		CostRow,
		ObservabilityRange,
	} from '@werkerai/domain';

	let { range }: { range: ObservabilityRange } = $props();

	const costs = $derived(await get_cost_rows(range));
	const total = $derived(costs.total);

	const paths = {
		agent: 'agents',
		workflow: 'workflows',
		factory: 'factories',
	} as const satisfies Record<CostKind, string>;

	const is_kind = (value: string): value is CostKind =>
		value in paths;

	const end = 'text-end';
	const figures = 'tabular-nums';

	const columns: Column<CostRow>[] = [
		{
			key: 'name',
			label: copy.name,
			sort: (row) => row_name(row),
			cell_class: 'max-w-72 truncate font-medium',
		},
		{
			key: 'kind',
			label: copy.kind,
			text: (row) => copy.kinds[row.kind],
			sort: (row) => copy.kinds[row.kind],
			filter: (row) => row.kind,
			filter_text: (kind) =>
				is_kind(kind) ? copy.kinds[kind] : kind,
			class: 'hidden sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
		{
			key: 'work',
			label: copy.work,
			text: (row) => String(row.work),
			sort: (row) => row.work,
			class: end,
			cell_class: figures,
		},
		{
			key: 'typical',
			label: copy.typical,
			text: (row) =>
				row.cost_typical === null
					? copy.empty_value
					: money(row.cost_typical),
			sort: (row) => row.cost_typical,
			class: end,
			cell_class: figures,
		},
		{
			key: 'total',
			label: copy.total,
			sort: (row) => row.total,
			class: end,
			cell_class: `font-medium ${figures}`,
		},
	];
</script>

<div class="grid gap-4">
	<p class="text-sm text-muted-foreground">
		{copy.costs_description}
	</p>

	<section
		class="grid grid-cols-2 gap-4 lg:grid-cols-4"
		aria-label={copy.all_work}
	>
		<StatTile
			label={copy.all_work}
			value={money(total.total)}
			detail={priced(total) ? undefined : copy.partly_priced}
		/>
		<StatTile
			label={copy.model_calls}
			value={money(total.model_cost)}
		/>
		<StatTile
			label={copy.sandbox_time}
			value={part_text(
				total.sandbox_cost,
				total.sandbox_complete,
				seconds(total),
			)}
			detail={
				total.sandbox_cost > 0
					? (seconds(total) ?? undefined)
					: undefined
			}
		/>
		<StatTile
			label={copy.service_calls}
			value={part_text(
				total.service_cost,
				total.service_complete,
				calls(total),
			)}
			detail={
				total.service_cost > 0
					? (calls(total) ?? undefined)
					: undefined
			}
		/>
	</section>

	<div class="overflow-hidden rounded-xl border bg-card">
		<DataTable
			rows={[...costs.rows]}
			{columns}
			key={(row) => `${row.kind}:${row.id}`}
			label={copy.costs_table}
			noun={copy.costs_noun}
			row_label={(row) => row_name(row)}
			filters={{ kind: ['workflow', 'factory'] }}
			{cell}
			{detail}
		>
			{#snippet empty()}
				{copy.no_rows}
			{/snippet}
		</DataTable>
	</div>
</div>

{#snippet detail(row: CostRow)}
	<svelte:boundary>
		<CostDetail {row} {range} />
		{#snippet pending()}
			<p role="status" class="text-sm text-muted-foreground">
				{copy.loading}
			</p>
		{/snippet}
	</svelte:boundary>
{/snippet}

{#snippet cell(row: CostRow, key: string)}
	{#if key === 'name' && row.missing}
		<span class="text-muted-foreground">{row_name(row)}</span>
	{:else if key === 'name'}
		<a href="/{paths[row.kind]}/{row.id}" class="hover:underline">
			{row.name}
		</a>
	{:else if key === 'total'}
		<Hint text={priced(row) ? undefined : copy.partly_priced}>
			{money(row.total)}{priced(row) ? '' : '*'}
		</Hint>
	{/if}
{/snippet}
