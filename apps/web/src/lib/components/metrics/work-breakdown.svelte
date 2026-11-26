<!-- A scope's metrics split by the version, the model or the task of each piece of work. -->
<script lang="ts">
	import {
		DataTable,
		type Column,
	} from '#lib/components/data-table/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { metrics_copy as copy } from '#lib/messaging.js';
	import {
		date_time,
		duration,
		money,
		percent,
	} from '#lib/observability-format.js';
	import { get_work_breakdown } from '#lib/observability.remote.js';
	import {
		work_dimensions,
		type ObservabilityRange,
		type WorkDimension,
		type WorkGroup,
		type WorkScope,
	} from '@werkerai/domain';

	let {
		scope,
		range = '30d',
	}: { scope: WorkScope; range?: ObservabilityRange } = $props();

	// The tenant's work has no one definition to have versions of.
	const offered = $derived(
		work_dimensions.filter(
			(dimension) =>
				dimension !== 'version' || scope.kind !== 'tenant',
		),
	);

	let chosen = $state<WorkDimension>('version');
	const by = $derived(offered.includes(chosen) ? chosen : 'model');

	const groups = $derived(
		await get_work_breakdown({ scope, by, range }),
	);

	const is_dimension = (value: string): value is WorkDimension =>
		work_dimensions.some((dimension) => dimension === value);

	const dash = copy.empty_value;
	const end = 'text-end';
	const figures = 'tabular-nums';

	function label(group: WorkGroup) {
		if (by === 'task') return group.title || dash;

		if (by === 'version')
			return group.key === null
				? copy.no_version
				: copy.version(group.key);

		if (group.key === null) return copy.no_model;

		return group.key === 'mixed' ? copy.mixed_models : group.key;
	}

	const stepped_in = (group: WorkGroup) =>
		group.finished ? group.interventions / group.finished : null;

	const columns = $derived<Column<WorkGroup>[]>([
		{
			key: 'group',
			label: copy.dimensions[by],
			sort: (group) => label(group),
			cell_class: 'max-w-96',
		},
		{
			key: 'finished',
			label: copy.volume,
			text: (group) => String(group.finished),
			sort: (group) => group.finished,
			class: end,
			cell_class: figures,
		},
		{
			key: 'success',
			label: copy.success,
			text: (group) =>
				group.finished ? percent(group.done, group.finished) : dash,
			sort: (group) =>
				group.finished ? group.done / group.finished : null,
			class: end,
			cell_class: figures,
		},
		{
			key: 'typical',
			label: copy.typical_cost,
			text: (group) =>
				group.cost_typical === null
					? dash
					: `${money(group.cost_typical)}${group.complete ? '' : '*'}`,
			sort: (group) => group.cost_typical,
			class: end,
			cell_class: figures,
		},
		{
			key: 'high',
			label: copy.high_cost,
			text: (group) =>
				group.cost_high === null ? dash : money(group.cost_high),
			sort: (group) => group.cost_high,
			class: `hidden ${end} md:table-cell`,
			cell_class: figures,
		},
		{
			key: 'time',
			label: copy.typical_time,
			text: (group) =>
				group.work_ms_typical === null
					? dash
					: duration(group.work_ms_typical),
			sort: (group) => group.work_ms_typical,
			class: `hidden ${end} sm:table-cell`,
			cell_class: figures,
		},
		{
			key: 'stepped_in',
			label: copy.per_piece,
			text: (group) => {
				const rate = stepped_in(group);

				return rate === null
					? dash
					: rate.toFixed(1).replace(/\.0$/, '');
			},
			sort: stepped_in,
			class: `hidden ${end} lg:table-cell`,
			cell_class: figures,
		},
		{
			key: 'total',
			label: copy.total,
			text: (group) => money(group.cost_total),
			sort: (group) => group.cost_total,
			class: `hidden ${end} sm:table-cell`,
			cell_class: figures,
		},
	]);
</script>

<section class="grid gap-2">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<h2 class="text-sm font-medium">{copy.compare}</h2>
		<ToggleGroup.Root
			type="single"
			variant="outline"
			size="sm"
			value={by}
			onValueChange={(value) => {
				if (is_dimension(value)) chosen = value;
			}}
			aria-label={copy.compare_by}
		>
			{#each offered as dimension (dimension)}
				<ToggleGroup.Item value={dimension}>
					{copy.dimensions[dimension]}
				</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
	</div>
	<p class="text-xs text-muted-foreground">{copy.compare_note}</p>
	<div class="overflow-hidden rounded-xl border bg-card">
		{#key by}
			<DataTable
				rows={[...groups]}
				{columns}
				key={(group) => group.key ?? ''}
				label={copy.compare_label}
				noun={copy.compare_noun}
				{cell}
			>
				{#snippet empty()}
					{copy.no_groups}
				{/snippet}
			</DataTable>
		{/key}
	</div>
</section>

{#snippet cell(group: WorkGroup, key: string)}
	{#if key === 'group'}
		<span class="block truncate font-medium">{label(group)}</span>
		<span class="block truncate text-xs text-muted-foreground">
			{copy.used(
				date_time(group.first_started_at),
				date_time(group.last_started_at),
			)}
		</span>
	{/if}
{/snippet}
