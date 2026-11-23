<!-- Ported from my-pi's pi-observability (views/tools-view.svelte). -->
<script lang="ts">
	import FailuresList from '#lib/components/observability/failures-list.svelte';
	import StatTile from '#lib/components/observability/stat-tile.svelte';
	import ToolLatencyChart from '#lib/components/observability/tool-latency-chart.svelte';
	import ToolsTable from '#lib/components/observability/tools-table.svelte';
	import * as Card from '#lib/components/ui/card/index.js';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		duration,
		number_crunch,
		percent,
	} from '#lib/observability-format.js';
	import {
		get_failures,
		get_overview,
	} from '#lib/observability.remote.js';
	import type { ObservabilityRange } from '@werkerai/domain';

	let {
		range,
		time_zone,
	}: { range: ObservabilityRange; time_zone: string } = $props();

	const [overview, failures] = $derived(
		await Promise.all([
			get_overview({ range, time_zone }),
			get_failures(range),
		]),
	);

	const rows = $derived(overview.tools);

	const calls = $derived(
		rows.reduce((sum, tool) => sum + tool.calls, 0),
	);

	const errors = $derived(
		rows.reduce((sum, tool) => sum + tool.errors, 0),
	);

	const total_ms = $derived(
		rows.reduce((sum, tool) => sum + tool.total_ms, 0),
	);

	const most_errors = $derived(
		rows.toSorted((a, b) => b.errors - a.errors)[0],
	);
</script>

<div class="grid gap-4">
	<section
		class="grid grid-cols-2 gap-4 lg:grid-cols-4"
		aria-label={copy.tool_calls}
	>
		<StatTile label={copy.tools_used} value={String(rows.length)} />
		<StatTile label={copy.calls} value={number_crunch(calls)} />
		<StatTile
			label={copy.errors}
			value={percent(errors, calls)}
			detail={most_errors && most_errors.errors > 0
				? copy.most_errors(most_errors.name, most_errors.errors)
				: copy.no_failed_calls}
			tone={errors / Math.max(1, calls) > 0.05
				? 'destructive'
				: 'default'}
		/>
		<StatTile label={copy.time_in_tools} value={duration(total_ms)} />
	</section>

	<Card.Root class="pb-0">
		<Card.Header>
			<Card.Title>{copy.recent_failures}</Card.Title>
			<Card.Description>{copy.recent_failures_note}</Card.Description>
		</Card.Header>
		<Card.Content class="max-h-112 overflow-auto border-t px-0">
			<FailuresList {failures} />
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>{copy.slowest_tools}</Card.Title>
			<Card.Description>{copy.p95_duration_top}</Card.Description>
		</Card.Header>
		<Card.Content>
			<ToolLatencyChart tools={rows} limit={12} />
		</Card.Content>
	</Card.Root>

	<Card.Root class="pb-0">
		<Card.Header>
			<Card.Title>{copy.all_tools}</Card.Title>
			<Card.Description>{copy.sorted_by_time}</Card.Description>
		</Card.Header>
		<Card.Content class="px-0">
			<ToolsTable tools={rows} />
		</Card.Content>
	</Card.Root>
</div>
