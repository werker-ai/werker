<!-- A factory's rooms: what the requests sent in each came to. -->
<script lang="ts">
	import {
		DataTable,
		type Column,
	} from '#lib/components/data-table/index.js';
	import Hint from '#lib/components/hint.svelte';
	import { metrics_copy as copy } from '#lib/messaging.js';
	import {
		duration,
		money,
		percent,
	} from '#lib/observability/format.js';
	import type { RoomMetrics } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';

	let {
		factory_id,
		rooms,
	}: { factory_id: string; rooms: readonly RoomMetrics[] } = $props();

	const end = 'text-end';
	const figures = 'tabular-nums';
	const dash = copy.empty_value;

	const columns: Column<RoomMetrics>[] = [
		{
			key: 'room',
			label: copy.room,
			sort: (room) => room.subject,
			cell_class: 'max-w-64 truncate font-medium',
		},
		{
			key: 'requests',
			label: copy.requests,
			text: (room) => String(room.finished),
			sort: (room) => room.finished,
			class: end,
			cell_class: figures,
		},
		{
			key: 'success',
			label: copy.success,
			text: (room) =>
				room.finished ? percent(room.done, room.finished) : dash,
			sort: (room) =>
				room.finished ? room.done / room.finished : null,
			class: `hidden ${end} sm:table-cell`,
			cell_class: figures,
		},
		{
			key: 'typical',
			label: copy.typical_cost,
			text: (room) =>
				room.cost_typical === null ? dash : money(room.cost_typical),
			sort: (room) => room.cost_typical,
			class: end,
			cell_class: figures,
		},
		{
			key: 'high',
			label: copy.high_cost,
			text: (room) =>
				room.cost_high === null ? dash : money(room.cost_high),
			sort: (room) => room.cost_high,
			class: `hidden ${end} md:table-cell`,
			cell_class: figures,
		},
		{
			key: 'turns',
			label: copy.typical_turns,
			text: (room) =>
				room.turns_typical === null
					? dash
					: String(Math.round(room.turns_typical * 10) / 10),
			sort: (room) => room.turns_typical,
			class: `hidden ${end} sm:table-cell`,
			cell_class: figures,
		},
		{
			key: 'time',
			label: copy.typical_time,
			text: (room) =>
				room.work_ms_typical === null
					? dash
					: duration(room.work_ms_typical),
			sort: (room) => room.work_ms_typical,
			class: `hidden ${end} lg:table-cell`,
			cell_class: figures,
		},
		{
			key: 'stepped_in',
			label: copy.stepped_in,
			text: (room) => String(room.interventions),
			sort: (room) => room.interventions,
			class: `hidden ${end} lg:table-cell`,
			cell_class: figures,
		},
		{
			key: 'total',
			label: copy.total,
			sort: (room) => room.cost_total,
			class: end,
			cell_class: `font-medium ${figures}`,
		},
	];
</script>

<div class="overflow-hidden rounded-xl border bg-card">
	<DataTable
		rows={[...rooms]}
		{columns}
		key={(room) => room.thread_id}
		label={copy.rooms_label}
		noun={copy.rooms_noun}
		{cell}
	>
		{#snippet empty()}
			{copy.no_rooms}
		{/snippet}
	</DataTable>
</div>

{#snippet cell(room: RoomMetrics, key: string)}
	{#if key === 'room'}
		<a
			href="/factories/{factory_id}/threads/{room.thread_id}"
			class="hover:underline"
		>
			{room.subject}
		</a>
		{#if room.archived}
			<Badge variant="outline" class="ml-1.5">{copy.archived}</Badge>
		{/if}
	{:else if key === 'total'}
		<Hint text={room.complete ? undefined : copy.incomplete}>
			{money(room.cost_total)}{room.complete ? '' : '*'}
		</Hint>
	{/if}
{/snippet}
