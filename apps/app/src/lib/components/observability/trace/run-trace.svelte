<!-- Ported from my-pi's pi-observability (views/session-view.svelte); a session there is a run here. The breadcrumb, header and live badge are the run page's own; the context meter and Events tab are left out (see apps/site/src/content/docs/engineering/observability.md). -->
<script lang="ts">
	import StatTile from '#lib/components/observability/stat-tile.svelte';
	import ContextTab from '#lib/components/observability/trace/context-tab.svelte';
	import RunCost from '#lib/components/observability/trace/run-cost.svelte';
	import SpanSheet from '#lib/components/observability/trace/span-sheet.svelte';
	import ToolsTab, {
		ordered_tools,
		type ToolOrder,
	} from '#lib/components/observability/trace/tools-tab.svelte';
	import TraceTab from '#lib/components/observability/trace/trace-tab.svelte';
	import TurnTimeChart from '#lib/components/observability/trace/turn-time-chart.svelte';
	import TurnsTab from '#lib/components/observability/trace/turns-tab.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		duration,
		money,
		number_crunch,
		percent,
	} from '#lib/observability/format.js';
	import { find_span, trace_rows } from '#lib/observability/trace.js';
	import { get_run_trace } from '#lib/remote/observability.remote.js';
	import type { RunDetail } from '@werkerai/domain';
	import * as Card from '@werkerai/ui/card';
	import * as Empty from '@werkerai/ui/empty';
	import * as Tabs from '@werkerai/ui/tabs';

	let {
		run,
		step_names,
		span = null,
		on_select,
	}: {
		run: RunDetail;
		step_names: readonly string[];
		/** The selected span, owned by the URL (?span=). */
		span?: string | null;
		on_select: (span_id: string | null) => void;
	} = $props();

	let tab = $state('trace');
	let tool_order = $state<ToolOrder>('time');

	const trace = $derived(await get_run_trace(run.id));
	const metrics = $derived(trace.metrics);
	const turns = $derived(trace.turns);
	const tools = $derived(trace.tools);

	const model_ms = $derived(
		turns.reduce((sum, turn) => sum + (turn.provider_ms ?? 0), 0),
	);

	const tool_ms = $derived(
		turns.reduce((sum, turn) => sum + (turn.tool_ms ?? 0), 0),
	);

	const turn_ms = $derived(
		turns.reduce((sum, turn) => sum + turn.duration_ms, 0),
	);

	const selected = $derived(
		span ? find_span(trace.timeline.runs, span) : null,
	);

	// Previous and next in the sheet follow the list behind it: the
	// tool calls as the Tools tab orders them, else every model and tool
	// call in the order it ran.
	const sequence = $derived(
		tab === 'tools'
			? ordered_tools(tools, tool_order).map((tool) => tool.span_id)
			: trace.timeline.runs.flatMap((step) =>
					trace_rows(step)
						.filter(({ span: row }) => row.kind !== 'turn')
						.map(({ span: row }) => row.id),
				),
	);
</script>

<div class="grid grid-cols-1 gap-4">
	{#if turns.length === 0}
		<Empty.Root class="border border-dashed">
			<Empty.Header>
				<Empty.Description>{copy.trace_pending}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else}
		<section
			class="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6"
			aria-label={copy.run_totals}
		>
			<StatTile label={copy.cost} value={money(trace.cost.total)} />
			<StatTile
				label={copy.tokens}
				value={number_crunch(
					metrics.input_tokens + metrics.output_tokens,
				)}
				detail={copy.tokens_with_cache(
					number_crunch(metrics.total_tokens),
				)}
			/>
			<StatTile
				label={copy.turns}
				value={String(metrics.turns)}
				detail={copy.elapsed(duration(metrics.elapsed_ms))}
			/>
			<StatTile
				label={copy.tool_calls}
				value={String(metrics.tool_calls)}
				detail={
					metrics.tool_failures > 0
						? copy.failed_count(metrics.tool_failures)
						: copy.none_failed
				}
				tone={metrics.tool_failures > 0 ? 'destructive' : 'default'}
			/>
			<StatTile
				label={copy.model_time}
				value={duration(model_ms)}
				detail={copy.of_turn_time(percent(model_ms, turn_ms))}
			/>
			<StatTile
				label={copy.tool_time}
				value={duration(tool_ms)}
				detail={copy.of_turn_time(percent(tool_ms, turn_ms))}
			/>
		</section>

		<Card.Root>
			<Card.Header>
				<Card.Title>{copy.turn_time_title}</Card.Title>
				<Card.Description>{copy.turn_time_note}</Card.Description>
			</Card.Header>
			<Card.Content>
				<TurnTimeChart {turns} />
			</Card.Content>
		</Card.Root>

		<Card.Root class="pb-0">
			<Tabs.Root bind:value={tab}>
				<div class="flex flex-wrap items-center gap-2 px-4">
					<Tabs.List>
						<Tabs.Trigger value="trace">
							{copy.tab_trace}
						</Tabs.Trigger>
						<Tabs.Trigger value="turns">
							{copy.tab_turns}
							<span class="text-muted-foreground">
								{turns.length}
							</span>
						</Tabs.Trigger>
						<Tabs.Trigger value="tools">
							{copy.tab_tools_run}
							<span class="text-muted-foreground">
								{tools.length}
							</span>
						</Tabs.Trigger>
						<Tabs.Trigger value="context">
							{copy.tab_context}
						</Tabs.Trigger>
					</Tabs.List>
				</div>
				<Tabs.Content value="trace" class="pt-2">
					<TraceTab
						timeline={trace.timeline}
						selected_id={span}
						{on_select}
					/>
				</Tabs.Content>
				<Tabs.Content value="turns" class="pt-2">
					<TurnsTab {turns} />
				</Tabs.Content>
				<Tabs.Content value="tools" class="pt-2">
					<ToolsTab
						{tools}
						selected_id={span}
						bind:order={tool_order}
						on_open={on_select}
					/>
				</Tabs.Content>
				<Tabs.Content value="context" class="pt-2">
					<ContextTab {run} prompt={trace.prompt} />
				</Tabs.Content>
			</Tabs.Root>
		</Card.Root>
	{/if}

	<RunCost {trace} {step_names} />
</div>

<SpanSheet
	run_id={run.id}
	span={selected}
	{sequence}
	on_step={on_select}
	bind:open={
		() => selected !== null, (value) => !value && on_select(null)
	}
/>
