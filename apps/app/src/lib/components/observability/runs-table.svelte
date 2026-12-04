<!-- Ported from my-pi's pi-observability (components/sessions-table.svelte); a session there is a run here. -->
<script lang="ts">
	import {
		DataTable,
		type Column,
		type RemoteList,
	} from '#lib/components/data-table/index.js';
	import RunDuration from '#lib/components/run/run-duration.svelte';
	import { run_elapsed } from '#lib/duration.js';
	import {
		app_copy,
		observability_copy as copy,
	} from '#lib/messaging.js';
	import {
		money,
		number_crunch,
		relative_time,
		short_id,
	} from '#lib/observability/format.js';
	import { run_title } from '#lib/run/feed.js';
	import type { RunStats } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';

	let {
		runs,
		show_model = true,
		remote,
	}: {
		runs: readonly RunStats[];
		show_model?: boolean;
		/** One page of a list the server searches, filters and sorts. */
		remote?: RemoteList;
	} = $props();

	const now = Date.now();

	const columns = $derived.by(() => {
		const all: Column<RunStats>[] = [
			{
				key: 'run',
				label: copy.run,
				sort: (run) => run_title(run),
				// By the workflow or agent the run belongs to, on the
				// whole list; not on a short one.
				filter: remote
					? (run) => run.workflow_name ?? run.agent_name
					: undefined,
				filter_label: copy.group,
				cell_class: 'max-w-72',
			},
			{
				key: 'model',
				label: copy.model,
				sort: (run) => run.model,
				filter: remote ? (run) => run.model : undefined,
				text: (run) => run.model ?? '—',
				class: 'hidden lg:table-cell',
				cell_class: 'font-mono text-xs text-muted-foreground',
			},
			{
				key: 'turns',
				label: copy.turns,
				sort: (run) => run.turns,
				text: (run) => String(run.turns),
				class: 'text-right',
				cell_class: 'tabular-nums',
			},
			{
				key: 'tool_errors',
				label: copy.tool_errors,
				sort: (run) => run.tool_errors,
				class: 'text-right',
			},
			{
				key: 'tokens',
				label: copy.tokens,
				sort: (run) => run.input_tokens + run.output_tokens,
				text: (run) =>
					number_crunch(run.input_tokens + run.output_tokens),
				class: 'hidden text-right sm:table-cell',
				cell_class: 'tabular-nums',
			},
			{
				key: 'cost',
				label: copy.cost,
				sort: (run) => run.cost_usd,
				text: (run) => money(run.cost_usd),
				class: 'text-right',
				cell_class: 'tabular-nums',
			},
			{
				key: 'duration',
				label: copy.duration,
				sort: (run) =>
					run_elapsed(run, run.status === 'running' ? now : 0),
				class: 'hidden text-right md:table-cell',
				cell_class: 'whitespace-nowrap text-muted-foreground',
			},
			{
				key: 'last_active',
				label: copy.last_active,
				sort: (run) => Date.parse(run.last_ts),
				class: 'text-right',
				cell_class: 'whitespace-nowrap',
			},
		];

		return show_model
			? all
			: all.filter((column) => column.key !== 'model');
	});
</script>

<DataTable
	rows={[...runs]}
	{columns}
	key={(run) => run.run_id}
	href={(run) => `/runs/${run.run_id}?tab=trace`}
	label={copy.runs_table}
	noun={copy.runs_noun}
	{remote}
>
	{#snippet cell(run, column)}
		{#if column === 'run'}
			<span class="block truncate font-medium">{run_title(run)}</span>
			<span
				class="block truncate font-mono text-xs text-muted-foreground"
			>
				{short_id(run.run_id)}
			</span>
		{:else if column === 'tool_errors'}
			<span
				class={[
					'tabular-nums',
					run.tool_errors > 0
						? 'text-destructive'
						: 'text-muted-foreground',
				]}
			>
				{run.tool_errors}
				<span class="text-muted-foreground">/ {run.tool_calls}</span>
			</span>
		{:else if column === 'duration'}
			<RunDuration {run} fallback="—" />
		{:else if run.status === 'running'}
			<Badge variant="outline" class="gap-1.5">
				<span class="size-1.5 rounded-full bg-success"
				></span>{app_copy.live}
			</Badge>
		{:else}
			<span class="text-muted-foreground"
				>{relative_time(run.last_ts, now)}</span
			>
		{/if}
	{/snippet}
</DataTable>
