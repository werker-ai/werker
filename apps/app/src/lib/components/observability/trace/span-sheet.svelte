<!-- Ported from my-pi's pi-observability (views/session/span-sheet.svelte). Werker keeps no per-event payloads, so the Events section is left out; a tool's input and output come from its span, read when it opens (span-text.svelte). -->
<script lang="ts">
	import CopyButton from '#lib/components/copy-button.svelte';
	import SpanText from '#lib/components/observability/trace/span-text.svelte';
	import Pending from '#lib/components/page/pending.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		clock,
		duration,
		money,
		number_crunch,
		tool_display_name,
	} from '#lib/observability/format.js';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import type { TimelineSpan } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Sheet from '@werkerai/ui/sheet';

	let {
		run_id,
		span,
		sequence = [],
		on_step,
		open = $bindable(false),
	}: {
		run_id: string;
		span: TimelineSpan | null;
		/** Span IDs in the order the list behind the sheet shows them. */
		sequence?: readonly string[];
		/** Opens another span from `sequence` in place of this one. */
		on_step?: (span_id: string) => void;
		open?: boolean;
	} = $props();

	// Calls a tool made are recorded with their duration only.
	const nested = $derived(span?.id.includes('/nested:') ?? false);

	const position = $derived(span ? sequence.indexOf(span.id) : -1);

	const previous = $derived(
		position > 0 ? sequence[position - 1] : undefined,
	);

	const next = $derived(
		position >= 0 ? sequence[position + 1] : undefined,
	);

	const facts = $derived.by(() => {
		if (!span) return [];

		const items: [string, string][] = [
			[copy.started, clock(span.start_ts)],
			[
				copy.duration,
				span.open
					? `${duration(span.duration_ms)}+`
					: duration(span.duration_ms),
			],
		];

		if (span.interrupted)
			items.push([copy.status, copy.interrupted_status]);

		if (span.kind === 'model') {
			if (span.requested_model)
				items.push([copy.requested_model, span.requested_model]);

			if (span.response_model)
				items.push([copy.responding_model, span.response_model]);
		}

		if (span.exit_code !== null)
			items.push([copy.exit_code, String(span.exit_code)]);

		if (span.input_tokens !== null)
			items.push([
				copy.tokens,
				copy.tokens_value(
					number_crunch(span.input_tokens),
					number_crunch(span.output_tokens ?? 0),
					number_crunch(span.cache_read_tokens ?? 0),
				),
			]);

		if (span.cost_usd !== null)
			items.push([copy.cost, money(span.cost_usd)]);

		return items;
	});
</script>

<Sheet.Root bind:open>
	<Sheet.Content class="w-full gap-0 sm:max-w-[min(56rem,70vw)]">
		{#if span}
			<Sheet.Header class="border-b">
				<Sheet.Description>
					{copy.kind_labels[span.kind]}
				</Sheet.Description>
				<Sheet.Title class="flex flex-wrap items-center gap-2">
					<span class="break-all">
						{span.kind === 'tool'
							? tool_display_name(span.name)
							: span.name}
					</span>
					{#if span.error}
						<Badge variant="destructive">{copy.failed}</Badge>
					{:else if span.interrupted}
						<Badge variant="secondary">{copy.interrupted}</Badge>
					{:else if span.open}
						<Badge variant="outline">{copy.no_end_event}</Badge>
					{/if}
				</Sheet.Title>
				{#if span.detail && span.kind === 'model'}
					<p class="font-mono text-xs text-muted-foreground">
						{copy.stop_reason(span.detail)}
					</p>
				{/if}
				{#if position >= 0 && sequence.length > 1}
					<div class="flex items-center gap-1">
						<Button
							variant="outline"
							size="sm"
							disabled={!previous}
							onclick={() => previous && on_step?.(previous)}
						>
							<ChevronLeftIcon />{copy.previous_span}
						</Button>
						<Button
							variant="outline"
							size="sm"
							disabled={!next}
							onclick={() => next && on_step?.(next)}
						>
							{copy.next_span}<ChevronRightIcon />
						</Button>
						<span
							class="ml-1 text-xs text-muted-foreground tabular-nums"
						>
							{copy.span_position(position + 1, sequence.length)}
						</span>
					</div>
				{/if}
			</Sheet.Header>
			<div class="min-h-0 min-w-0 flex-1 overflow-y-auto">
				<div class="grid grid-cols-[minmax(0,1fr)] gap-5 p-4">
					{#if !nested}
						{#key span.id}
							<svelte:boundary>
								<SpanText {run_id} {span} />
								{#snippet pending()}
									<Pending class="h-40" />
								{/snippet}
							</svelte:boundary>
						{/key}
					{/if}

					<dl
						class="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm"
					>
						{#each facts as [label, value] (label)}
							<dt class="text-muted-foreground">{label}</dt>
							<dd class="break-all tabular-nums">{value}</dd>
						{/each}
					</dl>
					{#if nested}
						<p class="text-xs text-muted-foreground">
							{copy.nested_started_note}
						</p>
					{/if}

					{#if span.error_text}
						<section
							class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5"
						>
							<div class="flex items-center justify-between">
								<h3 class="text-sm font-medium text-destructive">
									{copy.error_output}
								</h3>
								<CopyButton
									value={span.error_text}
									label={copy.copy_error}
								/>
							</div>
							<pre
								class="max-h-112 overflow-auto rounded-lg border border-destructive/30 bg-destructive/5 p-3 font-mono text-xs leading-relaxed wrap-break-word whitespace-pre-wrap"
								>{span.error_text}</pre>
						</section>
					{:else if span.error}
						<p class="text-sm text-muted-foreground">
							{copy.no_error_recorded}
						</p>
					{/if}
				</div>
			</div>
		{/if}
	</Sheet.Content>
</Sheet.Root>
