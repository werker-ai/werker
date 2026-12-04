<!-- Ported from my-pi's pi-observability (components/tools-table.svelte). -->
<script lang="ts">
	import {
		DataTable,
		type Column,
	} from '#lib/components/data-table/index.js';
	import Hint from '#lib/components/hint.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		duration,
		number_crunch,
		percent,
		tool_display_name,
	} from '#lib/observability/format.js';
	import type { ToolStats } from '@werkerai/domain';

	let { tools }: { tools: readonly ToolStats[] } = $props();

	// Arrives sorted by total time, the table's own order.
	const columns: Column<ToolStats>[] = [
		{
			key: 'tool',
			label: copy.tool,
			sort: (tool) => tool_display_name(tool.name),
			cell_class: 'max-w-80 font-mono text-xs',
		},
		{
			key: 'calls',
			label: copy.calls,
			sort: (tool) => tool.calls,
			text: (tool) => number_crunch(tool.calls),
			class: 'text-right',
			cell_class: 'tabular-nums',
		},
		{
			key: 'errors',
			label: copy.errors,
			sort: (tool) => tool.errors,
			class: 'text-right',
		},
		{
			key: 'p50',
			label: copy.p50,
			sort: (tool) => tool.p50_ms,
			text: (tool) => duration(tool.p50_ms),
			class: 'text-right',
			cell_class: 'tabular-nums',
		},
		{
			key: 'p95',
			label: copy.p95_head,
			sort: (tool) => tool.p95_ms,
			text: (tool) => duration(tool.p95_ms),
			class: 'text-right',
			cell_class: 'tabular-nums',
		},
		{
			key: 'max',
			label: copy.max,
			sort: (tool) => tool.max_ms,
			text: (tool) => duration(tool.max_ms),
			class: 'hidden text-right md:table-cell',
			cell_class: 'tabular-nums',
		},
		{
			key: 'total',
			label: copy.total_time,
			sort: (tool) => tool.total_ms,
			text: (tool) => duration(tool.total_ms),
			class: 'text-right',
			cell_class: 'tabular-nums',
		},
	];
</script>

<DataTable
	rows={[...tools]}
	{columns}
	key={(tool) => tool.name}
	label={copy.tools_table}
	noun={copy.tools_noun}
>
	{#snippet cell(tool, column)}
		{#if column === 'tool'}
			<Hint text={tool.name} class="block truncate">
				{tool_display_name(tool.name)}
			</Hint>
		{:else if column === 'errors'}
			<span
				class={[
					'tabular-nums',
					tool.errors > 0
						? 'text-destructive'
						: 'text-muted-foreground',
				]}
			>
				{tool.errors > 0
					? `${tool.errors} · ${percent(tool.errors, tool.calls)}`
					: '0'}
			</span>
		{/if}
	{/snippet}
	{#snippet empty()}
		<p class="py-8 text-center text-sm text-muted-foreground">
			{copy.no_tool_calls_range}
		</p>
	{/snippet}
</DataTable>
