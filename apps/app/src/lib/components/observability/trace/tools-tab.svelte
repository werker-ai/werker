<!-- Ported from my-pi's pi-observability (views/session/tools-tab.svelte). Werker records no progress updates, so the Updates column is left out; a row opens its span in the trace. -->
<script lang="ts" module>
	import type { ToolSpanRow } from '@werkerai/domain';

	export type ToolOrder = 'time' | 'slowest';

	/** Tool calls as the table lists them. */
	export function ordered_tools(
		tools: readonly ToolSpanRow[],
		order: ToolOrder,
	): readonly ToolSpanRow[] {
		return order === 'time'
			? tools
			: tools.toSorted(
					(a, b) => (b.duration_ms ?? 0) - (a.duration_ms ?? 0),
				);
	}
</script>

<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		clock,
		duration,
		tool_display_name,
	} from '#lib/observability/format.js';
	import ArrowDownWideNarrowIcon from '@lucide/svelte/icons/arrow-down-wide-narrow';
	import ClockIcon from '@lucide/svelte/icons/clock';
	import CornerDownRightIcon from '@lucide/svelte/icons/corner-down-right';
	import { Badge } from '@werkerai/ui/badge';
	import * as Table from '@werkerai/ui/table';
	import * as ToggleGroup from '@werkerai/ui/toggle-group';

	let {
		tools,
		selected_id = null,
		order = $bindable('time'),
		on_open,
	}: {
		tools: readonly ToolSpanRow[];
		/** The span open in the sheet, if any. */
		selected_id?: string | null;
		order?: ToolOrder;
		on_open: (span_id: string) => void;
	} = $props();

	const rows = $derived(ordered_tools(tools, order));
</script>

<div class="flex justify-end px-4 pb-2">
	<!-- Single choice: clicking the active item would clear it, so the
		setter ignores empty values. -->
	<ToggleGroup.Root
		type="single"
		variant="outline"
		size="sm"
		aria-label={copy.order_label}
		bind:value={
			() => order,
			(value) => {
				if (value === 'time' || value === 'slowest') order = value;
			}
		}
	>
		<ToggleGroup.Item value="time"
			><ClockIcon />{copy.in_order}</ToggleGroup.Item
		>
		<ToggleGroup.Item value="slowest"
			><ArrowDownWideNarrowIcon
			/>{copy.slowest_first}</ToggleGroup.Item
		>
	</ToggleGroup.Root>
</div>
<Table.Root>
	<Table.Header>
		<Table.Row>
			<Table.Head>{copy.turn_started}</Table.Head>
			<Table.Head>{copy.tool}</Table.Head>
			<Table.Head class="text-right">{copy.duration}</Table.Head>
			<Table.Head>{copy.result}</Table.Head>
		</Table.Row>
	</Table.Header>
	<Table.Body>
		{#each rows as tool (tool.span_id)}
			<Table.Row
				class="relative"
				data-state={tool.span_id === selected_id
					? 'selected'
					: undefined}
			>
				<Table.Cell class="tabular-nums"
					>{clock(tool.start_ts)}</Table.Cell
				>
				<Table.Cell class="max-w-72 truncate font-mono text-xs">
					<Hint text={tool.tool_name}>
						{#snippet child(props)}
							<button
								{...props}
								type="button"
								class="truncate text-left after:absolute after:inset-0 hover:underline"
								onclick={(event) => {
									props.onclick?.(event);
									on_open(tool.span_id);
								}}
							>
								{#if tool.parent_tool_call_id}
									<CornerDownRightIcon
										class="inline-block size-3 align-middle"
										aria-hidden="true"
									/>
								{/if}
								{tool_display_name(tool.tool_name ?? 'unknown')}
							</button>
						{/snippet}
					</Hint>
				</Table.Cell>
				<Table.Cell class="text-right tabular-nums"
					>{duration(tool.duration_ms)}</Table.Cell
				>
				<Table.Cell>
					{#if tool.end_ts === null}
						<Badge variant="outline">{copy.running}</Badge>
					{:else if tool.is_error}
						<Badge variant="destructive">{copy.failed_lower}</Badge>
					{:else}
						<Badge variant="outline">{copy.ok}</Badge>
					{/if}
				</Table.Cell>
			</Table.Row>
		{:else}
			<Table.Row>
				<Table.Cell
					colspan={4}
					class="py-8 text-center text-muted-foreground"
				>
					{copy.no_tool_calls_run}
				</Table.Cell>
			</Table.Row>
		{/each}
	</Table.Body>
</Table.Root>
