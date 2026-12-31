<script lang="ts" module>
	/** The name and bar columns, shared with the trace's time header.
	 * On a phone the bars get two fifths of the row. */
	export const trace_columns =
		'grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:grid-cols-[minmax(10rem,18rem)_minmax(0,1fr)]';
</script>

<script lang="ts">
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		duration,
		tool_display_name,
	} from '#lib/observability/format.js';
	import { bar_position } from '#lib/observability/trace.js';
	import BotIcon from '@lucide/svelte/icons/bot';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import RepeatIcon from '@lucide/svelte/icons/repeat';
	import WrenchIcon from '@lucide/svelte/icons/wrench';
	import type { TimelineSpan } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';

	/** One span of a step's trace: its name, then its bar on the step's axis. */
	let {
		span,
		depth,
		run,
		selected,
		onselect,
	}: {
		span: TimelineSpan;
		/** How far under its turn the span is, for the indent. */
		depth: number;
		/** The step the span belongs to, whose length is the axis. */
		run: TimelineSpan;
		selected: boolean;
		onselect: () => void;
	} = $props();

	const position = $derived(bar_position(span, run));

	const label = $derived(
		span.kind === 'tool' ? tool_display_name(span.name) : span.name,
	);

	const bar_classes = {
		run: 'bg-muted-foreground/25',
		turn: 'bg-muted-foreground/20',
		model: 'bg-chart-1',
		tool: 'bg-chart-2',
	} as const;
</script>

<button
	type="button"
	class={[
		'grid w-full items-center text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none',
		trace_columns,
		selected && 'bg-muted',
	]}
	aria-label={copy.span_label(
		span.kind,
		label,
		duration(span.duration_ms),
		span.error,
	)}
	onclick={onselect}
>
	<span
		class="flex min-w-0 items-center gap-1.5 py-1 pr-2 text-xs"
		style:padding-left="{0.75 + depth * 0.9}rem"
	>
		{#if span.error}
			<CircleAlertIcon class="size-3.5 shrink-0 text-destructive" />
		{:else if span.kind === 'model'}
			<BotIcon class="size-3.5 shrink-0 text-muted-foreground" />
		{:else if span.kind === 'tool'}
			<WrenchIcon class="size-3.5 shrink-0 text-muted-foreground" />
		{:else}
			<RepeatIcon class="size-3.5 shrink-0 text-muted-foreground" />
		{/if}
		<span
			class={[
				span.detail && span.kind === 'tool'
					? 'max-w-[60%] shrink-0 truncate'
					: 'truncate',
				span.kind === 'turn' && 'font-medium',
				span.kind === 'tool' && 'font-mono',
				span.error && 'text-destructive',
			]}
		>
			{label}
		</span>
		{#if span.interrupted}
			<Badge variant="secondary" class="text-[10px]">
				{copy.interrupted}
			</Badge>
		{/if}
		{#if span.detail && span.kind === 'tool'}
			<span class="truncate font-mono text-muted-foreground">
				{span.detail}
			</span>
		{/if}
	</span>
	<span class="relative h-7 border-l">
		<span
			class={[
				'absolute top-1.5 h-4 min-w-0.5 rounded-sm',
				bar_classes[span.kind],
				span.error &&
					'ring-2 ring-destructive ring-offset-1 ring-offset-background',
				span.open && 'opacity-60',
			]}
			style:left="{position.left}%"
			style:width="{position.width}%"
		></span>
		<!-- Duration sits after the bar; before it when the bar
									ends near the right edge; inside it when the bar fills
									the row. -->
		{#if position.left + position.width > 88 && position.left <= 12}
			<span
				class="absolute top-1.5 rounded-sm bg-background/80 px-1 text-[11px] leading-4 text-foreground tabular-nums"
				style:right="calc({100 - position.left - position.width}% +
				0.25rem)"
			>
				{duration(span.duration_ms)}
			</span>
		{:else if position.left + position.width > 88}
			<span
				class="absolute top-1.5 text-[11px] leading-4 text-muted-foreground tabular-nums"
				style:right="calc({100 - position.left}% + 0.375rem)"
			>
				{duration(span.duration_ms)}
			</span>
		{:else}
			<span
				class="absolute top-1.5 text-[11px] leading-4 text-muted-foreground tabular-nums"
				style:left="calc({position.left +
				position.width}% + 0.375rem)"
			>
				{duration(span.duration_ms)}
			</span>
		{/if}
	</span>
</button>
