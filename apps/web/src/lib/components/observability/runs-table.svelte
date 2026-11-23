<!-- Ported from my-pi's pi-observability (components/sessions-table.svelte); a session there is a run here. -->
<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import {
		app_copy,
		observability_copy as copy,
	} from '#lib/messaging.js';
	import {
		money,
		number_crunch,
		relative_time,
		short_id,
	} from '#lib/observability-format.js';
	import { run_title } from '#lib/run-feed.js';
	import type { RunStats } from '@werkerai/domain';

	let {
		runs,
		show_model = true,
	}: { runs: readonly RunStats[]; show_model?: boolean } = $props();

	const now = Date.now();
</script>

<Table.Root>
	<Table.Header>
		<Table.Row>
			<Table.Head>{copy.run}</Table.Head>
			{#if show_model}<Table.Head class="hidden lg:table-cell"
					>{copy.model}</Table.Head
				>{/if}
			<Table.Head class="text-right">{copy.turns}</Table.Head>
			<Table.Head class="text-right">{copy.tool_errors}</Table.Head>
			<Table.Head class="hidden text-right sm:table-cell"
				>{copy.tokens}</Table.Head
			>
			<Table.Head class="text-right">{copy.cost}</Table.Head>
			<Table.Head class="text-right">{copy.last_active}</Table.Head>
		</Table.Row>
	</Table.Header>
	<Table.Body>
		{#each runs as run (run.run_id)}
			<Table.Row class="relative">
				<Table.Cell class="max-w-72">
					<a
						href="/runs/{run.run_id}?tab=trace"
						class="block truncate font-medium after:absolute after:inset-0 hover:underline"
					>
						{run_title(run)}
					</a>
					<span
						class="block truncate font-mono text-xs text-muted-foreground"
						>{short_id(run.run_id)}</span
					>
				</Table.Cell>
				{#if show_model}
					<Table.Cell
						class="hidden font-mono text-xs text-muted-foreground lg:table-cell"
						>{run.model ?? '—'}</Table.Cell
					>
				{/if}
				<Table.Cell class="text-right tabular-nums"
					>{run.turns}</Table.Cell
				>
				<Table.Cell
					class={[
						'text-right tabular-nums',
						run.tool_errors > 0
							? 'text-destructive'
							: 'text-muted-foreground',
					]}
				>
					{run.tool_errors}
					<span class="text-muted-foreground">/ {run.tool_calls}</span
					>
				</Table.Cell>
				<Table.Cell
					class="hidden text-right tabular-nums sm:table-cell"
				>
					{number_crunch(run.input_tokens + run.output_tokens)}
				</Table.Cell>
				<Table.Cell class="text-right tabular-nums"
					>{money(run.cost_usd)}</Table.Cell
				>
				<Table.Cell class="text-right whitespace-nowrap">
					{#if run.status === 'running'}
						<Badge variant="outline" class="gap-1.5">
							<span class="size-1.5 rounded-full bg-success"
							></span>{app_copy.live}
						</Badge>
					{:else}
						<span class="text-muted-foreground"
							>{relative_time(run.last_ts, now)}</span
						>
					{/if}
				</Table.Cell>
			</Table.Row>
		{:else}
			<Table.Row>
				<Table.Cell
					colspan={7}
					class="py-8 text-center text-muted-foreground"
				>
					{copy.no_runs}
				</Table.Cell>
			</Table.Row>
		{/each}
	</Table.Body>
</Table.Root>
