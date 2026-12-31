<!--
	Failed tool and model calls over a range, one page at a time: the
	database searches, filters and sorts, so a search finds a failure
	anywhere in the range. A row opens its span in the run's trace.
-->
<script lang="ts">
	import {
		DataTable,
		type Column,
	} from '#lib/components/data-table/index.js';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		duration,
		relative_time,
		tool_display_name,
	} from '#lib/observability/format.js';
	import { get_failures } from '#lib/remote/observability.remote.js';
	import { run_title } from '#lib/run/feed.js';
	import {
		first_page,
		type FailureRow,
		type ListQuery,
		type ObservabilityRange,
	} from '@werkerai/domain';

	let { range }: { range: ObservabilityRange } = $props();

	let list = $state<ListQuery>(first_page);

	const failures = $derived(await get_failures({ range, list }));

	const now = Date.now();

	const display_name = (failure: FailureRow) =>
		failure.kind === 'tool'
			? tool_display_name(failure.name)
			: failure.name;

	// The first lines name the problem; the trace shows all of it.
	const first_lines = (text: string | null) =>
		text
			? text.trim().split('\n').slice(0, 3).join('\n')
			: copy.no_error_output;

	const columns: Column<FailureRow>[] = [
		{
			key: 'when',
			label: copy.when,
			sort: (failure) => failure.ts,
			cell_class: 'whitespace-nowrap text-muted-foreground',
			text: (failure) => relative_time(failure.ts, now),
		},
		{
			key: 'name',
			label: copy.tool_or_model,
			sort: display_name,
			filter: (failure) => failure.name,
			filter_text: (value) => tool_display_name(value),
			cell_class: 'max-w-56 truncate font-mono text-xs',
			text: display_name,
		},
		{
			key: 'kind',
			label: copy.kind,
			filter: (failure) => failure.kind,
			filter_text: copy.kind_label,
			class: 'hidden lg:table-cell',
			cell_class: 'text-muted-foreground',
			text: (failure) => copy.kind_label(failure.kind),
		},
		{
			key: 'run',
			label: copy.run,
			filter: (failure) =>
				failure.workflow_name ?? failure.agent_name,
			filter_label: copy.group,
			class: 'hidden md:table-cell',
			cell_class: 'max-w-56 truncate',
			text: run_title,
		},
		{ key: 'error', label: copy.error_output },
		{
			key: 'duration',
			label: copy.duration,
			sort: (failure) => failure.duration_ms,
			class: 'hidden text-right sm:table-cell',
			cell_class: 'tabular-nums text-muted-foreground',
			text: (failure) =>
				failure.duration_ms === null
					? '—'
					: duration(failure.duration_ms),
		},
	];
</script>

<DataTable
	rows={[...failures.rows]}
	{columns}
	key={(failure) => `${failure.run_id}:${failure.span_id}`}
	href={(failure) =>
		`/runs/${failure.run_id}?tab=trace&span=${encodeURIComponent(failure.span_id)}`
	}
	label={copy.failures_table}
	noun={copy.failures_noun}
	remote={{
		query: list,
		page: failures.page,
		total: failures.total,
		all: failures.all,
		options: failures.options,
		onquery: (next) => (list = next),
	}}
>
	{#snippet cell(failure, column)}
		{#if column === 'error'}
			<pre
				class={[
					'line-clamp-2 max-w-xl font-mono text-xs wrap-break-word whitespace-pre-wrap',
					failure.error_text
						? 'text-destructive'
						: 'text-muted-foreground',
				]}
				>{first_lines(failure.error_text)}</pre>
		{/if}
	{/snippet}
	{#snippet empty()}
		<p class="py-8 text-center text-sm text-muted-foreground">
			{copy.no_failures_range}
		</p>
	{/snippet}
</DataTable>
