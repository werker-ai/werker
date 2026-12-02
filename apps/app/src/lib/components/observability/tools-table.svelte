<!-- Ported from my-pi's pi-observability (components/tools-table.svelte). -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		duration,
		number_crunch,
		percent,
		tool_display_name,
	} from '#lib/observability/format.js';
	import type { ToolStats } from '@werkerai/domain';
	import * as Table from '@werkerai/ui/table';

	let { tools }: { tools: readonly ToolStats[] } = $props();
</script>

<Table.Root>
	<Table.Header>
		<Table.Row>
			<Table.Head>{copy.tool}</Table.Head>
			<Table.Head class="text-right">{copy.calls}</Table.Head>
			<Table.Head class="text-right">{copy.errors}</Table.Head>
			<Table.Head class="text-right">{copy.p50}</Table.Head>
			<Table.Head class="text-right">{copy.p95_head}</Table.Head>
			<Table.Head class="hidden text-right md:table-cell"
				>{copy.max}</Table.Head
			>
			<Table.Head class="text-right">{copy.total_time}</Table.Head>
		</Table.Row>
	</Table.Header>
	<Table.Body>
		{#each tools as tool (tool.name)}
			<Table.Row>
				<Table.Cell class="max-w-80 font-mono text-xs">
					<Hint text={tool.name} class="block truncate">
						{tool_display_name(tool.name)}
					</Hint>
				</Table.Cell>
				<Table.Cell class="text-right tabular-nums"
					>{number_crunch(tool.calls)}</Table.Cell
				>
				<Table.Cell
					class={[
						'text-right tabular-nums',
						tool.errors > 0
							? 'text-destructive'
							: 'text-muted-foreground',
					]}
				>
					{tool.errors > 0
						? `${tool.errors} · ${percent(tool.errors, tool.calls)}`
						: '0'}
				</Table.Cell>
				<Table.Cell class="text-right tabular-nums"
					>{duration(tool.p50_ms)}</Table.Cell
				>
				<Table.Cell class="text-right tabular-nums"
					>{duration(tool.p95_ms)}</Table.Cell
				>
				<Table.Cell
					class="hidden text-right tabular-nums md:table-cell"
					>{duration(tool.max_ms)}</Table.Cell
				>
				<Table.Cell class="text-right tabular-nums"
					>{duration(tool.total_ms)}</Table.Cell
				>
			</Table.Row>
		{:else}
			<Table.Row>
				<Table.Cell
					colspan={7}
					class="py-8 text-center text-muted-foreground"
				>
					{copy.no_tool_calls_range}
				</Table.Cell>
			</Table.Row>
		{/each}
	</Table.Body>
</Table.Root>
