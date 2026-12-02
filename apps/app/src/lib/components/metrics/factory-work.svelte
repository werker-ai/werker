<!-- A factory's requests: the five metrics, then what each room's requests came to. -->
<script lang="ts">
	import { metrics_copy as copy } from '#lib/messaging.js';
	import { get_room_metrics } from '#lib/remote/observability.remote.js';
	import type { ObservabilityRange } from '@werkerai/domain';
	import RoomsTable from './rooms-table.svelte';
	import WorkBreakdown from './work-breakdown.svelte';
	import WorkMetrics from './work-metrics.svelte';

	let {
		factory_id,
		range = '30d',
	}: { factory_id: string; range?: ObservabilityRange } = $props();

	const rooms = $derived(
		await get_room_metrics({ factory_id, range }),
	);
</script>

<WorkMetrics scope={{ kind: 'factory', id: factory_id }} {range} />

<WorkBreakdown scope={{ kind: 'factory', id: factory_id }} {range} />

{#if rooms.length}
	<section class="grid gap-2">
		<h2 class="text-sm font-medium">{copy.rooms}</h2>
		<p class="text-xs text-muted-foreground">{copy.rooms_note}</p>
		<RoomsTable {factory_id} {rooms} />
	</section>
{/if}
