<!-- Ported from my-pi's pi-observability (views/session/span-sheet.svelte). Werker keeps no per-event payloads, so the Events section is left out; a tool's input and output come from its span. -->
<script lang="ts">
	import CopyButton from '#lib/components/copy-button.svelte';
	import CodeView from '#lib/components/observability/trace/code-view.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		clock,
		duration,
		money,
		number_crunch,
		tool_display_name,
	} from '#lib/observability/format.js';
	import type { TimelineSpan } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import * as Sheet from '@werkerai/ui/sheet';

	let {
		span,
		open = $bindable(false),
	}: {
		span: TimelineSpan | null;
		open?: boolean;
	} = $props();

	// Calls a tool made are recorded with their duration only.
	const nested = $derived(span?.id.includes('/nested:') ?? false);

	// A tool's input is its script or command, else its arguments as JSON
	// (packages/runtime/src/spans.ts input_summary).
	const input_language = $derived.by(() => {
		if (span?.name === 'codemode') return 'javascript';

		if (span?.name === 'shell') return 'bash';

		return /^\s*[{[]/.test(span?.input_text ?? '') ? 'json' : 'text';
	});

	const output_language = $derived(
		/^\s*[{[]/.test(span?.output_text ?? '') ? 'json' : 'text',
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
				<Sheet.Description
					>{copy.kind_labels[span.kind]}</Sheet.Description
				>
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
			</Sheet.Header>
			<div class="min-h-0 min-w-0 flex-1 overflow-y-auto">
				<div class="grid grid-cols-[minmax(0,1fr)] gap-5 p-4">
					{#if span.input_text && span.kind === 'tool'}
						<CodeView
							code={span.input_text}
							language={input_language}
							label={copy.input}
						/>
					{/if}

					{#if span.output_text && span.kind === 'tool'}
						<CodeView
							code={span.output_text}
							language={output_language}
							label={copy.output}
						/>
					{/if}

					{#if span.kind === 'model'}
						<section class="grid min-w-0 gap-2">
							<h3 class="text-sm font-medium">{copy.response}</h3>
							{#if span.response_text}
								<CodeView
									code={span.response_text}
									language="markdown"
									label={copy.assistant_response}
								/>
								{#if span.response_text_truncated}
									<p class="text-xs text-muted-foreground">
										{copy.response_truncated}
									</p>
								{/if}
							{:else}
								<p class="text-sm text-muted-foreground">
									{span.interrupted
										? copy.no_response_interrupted
										: copy.no_visible_text}
								</p>
							{/if}
						</section>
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
								class="max-h-112 overflow-auto rounded-lg border border-destructive/30 bg-destructive/5 p-3 font-mono text-xs leading-relaxed wrap-break-word whitespace-pre-wrap">{span.error_text}</pre>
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
