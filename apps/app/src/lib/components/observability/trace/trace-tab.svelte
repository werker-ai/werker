<!-- Ported from my-pi's pi-observability (views/session/trace-tab.svelte). A run there is one prompt; here it is one step's conversation. -->
<script lang="ts">
	import SpanSheet from '#lib/components/observability/trace/span-sheet.svelte';
	import TraceSpanRow, {
		trace_columns,
	} from '#lib/components/observability/trace/span-row.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import { slide_open, trace_enter } from '#lib/motion.js';
	import { clock, duration } from '#lib/observability/format.js';
	import {
		contains_failure,
		failed_spans,
		find_span,
		is_open as run_is_open,
		run_of,
		trace_rows,
	} from '#lib/observability/trace.js';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import ArrowUpNarrowWideIcon from '@lucide/svelte/icons/arrow-up-narrow-wide';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import type { RunTimeline, TimelineSpan } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Collapsible from '@werkerai/ui/collapsible';
	import { Toggle } from '@werkerai/ui/toggle';
	import * as ToggleGroup from '@werkerai/ui/toggle-group';
	import ClockIcon from '@lucide/svelte/icons/clock';
	import { tick, untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { prefersReducedMotion } from 'svelte/motion';
	import { SvelteMap } from 'svelte/reactivity';

	let {
		timeline,
		selected_id = null,
		on_select,
	}: {
		timeline: RunTimeline;
		/** The selected span, owned by the URL (?span=). */
		selected_id?: string | null;
		on_select: (span_id: string | null) => void;
	} = $props();

	let failures_only = $state(false);

	// Latest first keeps the step being worked on at the top.
	let order = $state<'latest' | 'time'>('latest');

	// A bulk choice also applies to steps arriving after the click.
	let all_open = $state<boolean | null>(null);

	// Steps the reader opened or closed; others use default_open.
	const run_overrides = new SvelteMap<string, boolean>();

	// The span the page opened on, e.g. from the failures list. Its row
	// scrolls into view once, when it first renders.
	const arrival_id = untrack(() => selected_id);

	const latest_first = $derived(timeline.runs.toReversed());

	const runs = $derived(
		order === 'latest' ? latest_first : timeline.runs,
	);

	const failures = $derived(failed_spans(runs));

	// Creating the work is listed with the steps but is not one of them.
	const step_count = $derived(
		runs.filter((run) => !run.generation).length,
	);

	const selected = $derived(
		selected_id ? find_span(runs, selected_id) : null,
	);

	const selected_run_id = $derived(
		selected_id ? (run_of(runs, selected_id)?.id ?? null) : null,
	);

	const visible_runs = $derived(
		failures_only ? runs.filter(contains_failure) : runs,
	);

	// Left alone, only the latest step and the selected span's step
	// are open.
	const is_open = (run: TimelineSpan) =>
		run_is_open(run, {
			overrides: run_overrides,
			all_open,
			runs: latest_first,
			selected_run_id,
		});

	const any_open = $derived(runs.some(is_open));

	function toggle_all(): void {
		const next = !any_open;
		run_overrides.clear();
		all_open = next;
	}

	function scroll_to(span_id: string): void {
		document
			.getElementById(row_dom_id(span_id))
			?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	}

	async function next_failure(): Promise<void> {
		if (failures.length === 0) return;

		const current = failures.findIndex(
			(span) => span.id === selected_id,
		);

		const next = failures[(current + 1) % failures.length]!;
		const run = run_of(runs, next.id);

		if (run) run_overrides.set(run.id, true);
		on_select(next.id);
		await tick();
		scroll_to(next.id);
	}

	/** Scrolls the arrival span's row into view when it mounts. */
	function scroll_if_arrival(span_id: string) {
		return (node: HTMLElement) => {
			if (span_id === arrival_id)
				node.scrollIntoView({ block: 'center' });
		};
	}

	function row_dom_id(span_id: string): string {
		return `span-${span_id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
	}

	function failure_count(span: TimelineSpan): number {
		return failed_spans([span]).length;
	}

	const ticks = [0, 25, 50, 75, 100];

	// The first label starts at its tick, the last ends at it, the
	// others are centred on theirs.
	function tick_shift(value: number): string {
		if (value === 0) return '';

		return value === 100 ? '-translate-x-full' : '-translate-x-1/2';
	}
</script>

<div class="grid grid-cols-1 gap-3 px-4 pb-4">
	<div class="flex flex-wrap items-center gap-2">
		<p class="text-sm text-muted-foreground">
			{step_count}
			{copy.prompts(step_count)} ·
			<span
				class={failures.length > 0
					? 'font-medium text-destructive'
					: ''}
			>
				{failures.length}
				{copy.failures(failures.length)}
			</span>
		</p>
		<div class="ml-auto flex flex-wrap items-center gap-1">
			<span
				class="mr-2 hidden items-center gap-3 text-xs text-muted-foreground sm:flex"
			>
				<span class="flex items-center gap-1.5"
					><span class="size-2.5 rounded-sm bg-chart-1"
					></span>{copy.legend_model}</span
				>
				<span class="flex items-center gap-1.5"
					><span class="size-2.5 rounded-sm bg-chart-2"
					></span>{copy.legend_tool}</span
				>
				<span class="flex items-center gap-1.5"
					><CircleAlertIcon
						class="size-3.5 text-destructive"
					/>{copy.legend_failed}</span
				>
			</span>
			<Button
				variant="outline"
				size="sm"
				disabled={runs.length === 0}
				onclick={toggle_all}
			>
				{any_open ? copy.collapse_all : copy.expand_all}
			</Button>
			<!-- Single choice: clicking the active item would clear it, so
				the setter ignores empty values. -->
			<ToggleGroup.Root
				type="single"
				variant="outline"
				size="sm"
				aria-label={copy.step_order_label}
				bind:value={
					() => order,
					(value) => {
						if (value === 'latest' || value === 'time') order = value;
					}
				}
			>
				<ToggleGroup.Item value="latest"
					><ArrowUpNarrowWideIcon
					/>{copy.latest_first}</ToggleGroup.Item
				>
				<ToggleGroup.Item value="time"
					><ClockIcon />{copy.steps_in_order}</ToggleGroup.Item
				>
			</ToggleGroup.Root>
			<Toggle
				variant="outline"
				size="sm"
				bind:pressed={failures_only}
				disabled={failures.length === 0}
			>
				{copy.failures_only}
			</Toggle>
			<Button
				variant="outline"
				size="sm"
				disabled={failures.length === 0}
				onclick={next_failure}
			>
				<ArrowDownIcon />{copy.next_failure}
			</Button>
		</div>
	</div>

	{#each visible_runs as run (run.id)}
		{@const open = is_open(run)}
		{@const run_failures = failure_count(run)}
		<div
			animate:flip={{
				duration: prefersReducedMotion.current ? 0 : 220,
			}}
			in:trace_enter
		>
			<Collapsible.Root
				class="rounded-xl border"
				{open}
				onOpenChange={(value) => run_overrides.set(run.id, value)}
			>
				<Collapsible.Trigger
					class="group flex w-full items-center gap-2 px-3 py-2.5 text-left"
				>
					<ChevronRightIcon
						class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90"
					/>
					<span class="min-w-0 flex-1 truncate text-sm font-medium"
						>{run.name}</span
					>
					{#if run_failures > 0}
						<Badge variant="destructive"
							>{copy.failed_badge(run_failures)}</Badge
						>
					{/if}
					{#if run.interrupted}
						<Badge variant="secondary">{copy.interrupted}</Badge>
					{:else if run.open}
						<Badge variant="outline">{copy.no_end}</Badge>
					{/if}
					<span
						class="shrink-0 text-xs text-muted-foreground tabular-nums"
					>
						{clock(run.start_ts)} · {duration(run.duration_ms)}
					</span>
				</Collapsible.Trigger>

				<Collapsible.Content forceMount>
					{#snippet child({ props, open: content_open })}
						{#if content_open}
							<div {...props} class="border-t" transition:slide_open>
								<div
									class={[
										'grid border-b text-[11px] text-muted-foreground',
										trace_columns,
									]}
									aria-hidden="true"
								>
									<span></span>
									<div class="relative h-6">
										{#each ticks as tick_value (tick_value)}
											<span
												class={[
													'absolute top-1 whitespace-nowrap tabular-nums',
													tick_shift(tick_value),
													// A phone has room for the ends only.
													tick_value % 100 !== 0 &&
														'hidden sm:inline',
												]}
												style:left="{tick_value}%"
											>
												{tick_value === 0
													? '0'
													: duration(
															((run.end_ms - run.start_ms) *
																tick_value) /
																100,
														)}
											</span>
										{/each}
									</div>
								</div>
								<ul>
									{#each trace_rows(run, failures_only) as { span, depth } (span.id)}
										<li
											id={row_dom_id(span.id)}
											{@attach scroll_if_arrival(span.id)}
											transition:slide_open
										>
											<TraceSpanRow
												{span}
												{depth}
												{run}
												selected={selected_id === span.id}
												onselect={() => on_select(span.id)}
											/>
										</li>
									{/each}
								</ul>
							</div>
						{/if}
					{/snippet}
				</Collapsible.Content>
			</Collapsible.Root>
		</div>
	{:else}
		<p class="py-8 text-center text-sm text-muted-foreground">
			{failures_only ? copy.no_failures_run : copy.no_turns}
		</p>
	{/each}
</div>

<SpanSheet
	span={selected}
	bind:open={
		() => selected !== null, (value) => !value && on_select(null)
	}
/>
