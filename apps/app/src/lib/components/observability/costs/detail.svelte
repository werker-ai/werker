<!-- Werker: what one row of the costs holds: where its money went, its rooms, its spend per agent and its latest work. -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import RoomsTable from '#lib/components/metrics/rooms-table.svelte';
	import { metrics_copy as copy } from '#lib/messaging.js';
	import {
		money,
		number_crunch,
		relative_time,
	} from '#lib/observability/format.js';
	import { get_cost_detail } from '#lib/remote/observability.remote.js';
	import type {
		CostRow,
		CostWork,
		ObservabilityRange,
	} from '@werkerai/domain';
	import * as Table from '@werkerai/ui/table';
	import { calls, part_text, priced, seconds } from './parts.js';

	let { row, range }: { row: CostRow; range: ObservabilityRange } =
		$props();

	const detail = $derived(
		await get_cost_detail({ kind: row.kind, id: row.id, range }),
	);

	const now = Date.now();

	// A factory's work is requests; anything else is runs.
	const noun = $derived(
		copy.nouns[row.kind === 'factory' ? 'factory' : 'workflow'],
	);

	const parts = $derived([
		{ label: copy.model_calls, text: money(row.model_cost) },
		{
			label: copy.sandbox_time,
			text: [
				part_text(
					row.sandbox_cost,
					row.sandbox_complete,
					seconds(row),
				),
				row.sandbox_cost > 0 ? seconds(row) : null,
			]
				.filter(Boolean)
				.join(' · '),
		},
		{
			label: copy.service_calls,
			text: [
				part_text(row.service_cost, row.service_complete, calls(row)),
				row.service_cost > 0 ? calls(row) : null,
			]
				.filter(Boolean)
				.join(' · '),
		},
	]);

	// A request opens in its room; a run opens its trace.
	const href = (work: CostWork) =>
		work.run_id
			? `/runs/${work.run_id}?tab=trace`
			: `/factories/${work.factory_id}/threads/${work.thread_id}`;

	const outcome = (work: CostWork) => {
		if (!work.finished) return copy.outcomes.open;

		return work.done ? copy.outcomes.done : copy.outcomes.ended;
	};
</script>

<div class="grid gap-6">
	<section class="grid gap-2">
		<dl class="flex flex-wrap gap-x-8 gap-y-2 text-sm">
			{#each parts as part (part.label)}
				<div>
					<dt class="text-xs text-muted-foreground">{part.label}</dt>
					<dd class="tabular-nums">{part.text}</dd>
				</div>
			{/each}
		</dl>
		<p class="text-xs text-muted-foreground">
			{copy.tokens(
				number_crunch(row.input_tokens),
				number_crunch(row.output_tokens),
				number_crunch(row.cache_read_tokens),
			)}
		</p>
		{#if row.kind === 'agent'}
			<p class="text-xs text-muted-foreground">{copy.agent_note}</p>
		{/if}
	</section>

	{#if row.kind === 'factory'}
		<section class="grid gap-2">
			<h3 class="text-sm font-medium">{copy.rooms}</h3>
			<p class="text-xs text-muted-foreground">{copy.rooms_note}</p>
			<RoomsTable factory_id={row.id} rooms={detail.rooms} />
		</section>
	{/if}

	{#if detail.agents.length}
		<section class="grid gap-2">
			<h3 class="text-sm font-medium">{copy.agents}</h3>
			<p class="text-xs text-muted-foreground">{copy.agents_note}</p>
			<Table.Root aria-label={copy.agents}>
				<Table.Header>
					<Table.Row>
						<Table.Head>{copy.agent}</Table.Head>
						<Table.Head class="text-right">{copy.runs}</Table.Head>
						<Table.Head class="hidden text-right sm:table-cell">
							{copy.turns}
						</Table.Head>
						<Table.Head class="hidden text-right sm:table-cell">
							{copy.tokens_in}
						</Table.Head>
						<Table.Head class="hidden text-right sm:table-cell">
							{copy.tokens_out}
						</Table.Head>
						<Table.Head class="text-right">{copy.model}</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each detail.agents as agent (agent.id)}
						<Table.Row>
							<Table.Cell class="max-w-64 truncate font-medium">
								<a href="/agents/{agent.id}" class="hover:underline">
									{agent.name}
								</a>
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{agent.runs}
							</Table.Cell>
							<Table.Cell
								class="hidden text-right tabular-nums sm:table-cell"
							>
								{number_crunch(agent.turns)}
							</Table.Cell>
							<Table.Cell
								class="hidden text-right tabular-nums sm:table-cell"
							>
								{number_crunch(agent.input_tokens)}
							</Table.Cell>
							<Table.Cell
								class="hidden text-right tabular-nums sm:table-cell"
							>
								{number_crunch(agent.output_tokens)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{money(agent.model_cost)}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</section>
	{/if}

	<section class="grid gap-2">
		<h3 class="text-sm font-medium">{copy.latest(noun)}</h3>
		{#if row.work > detail.work.length}
			<p class="text-xs text-muted-foreground">
				{copy.latest_limit(detail.work.length, row.work, noun)}
			</p>
		{/if}
		<Table.Root aria-label={copy.latest(noun)}>
			<Table.Header>
				<Table.Row>
					<Table.Head>{copy.what}</Table.Head>
					<Table.Head class="hidden text-right sm:table-cell">
						{copy.started}
					</Table.Head>
					<Table.Head class="hidden sm:table-cell">
						{copy.outcome}
					</Table.Head>
					{#if row.kind === 'factory'}
						<Table.Head class="hidden text-right md:table-cell">
							{copy.member_turns}
						</Table.Head>
					{/if}
					<Table.Head class="text-right">{copy.total}</Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each detail.work as work (work.work_id)}
					<Table.Row>
						<Table.Cell class="max-w-96 truncate">
							<a
								href={href(work)}
								class="font-medium hover:underline"
							>
								{work.title || work.work_id.slice(0, 8)}
							</a>
						</Table.Cell>
						<Table.Cell
							class="hidden text-right whitespace-nowrap text-muted-foreground sm:table-cell"
						>
							{relative_time(work.started_at, now)}
						</Table.Cell>
						<Table.Cell
							class="hidden text-muted-foreground sm:table-cell"
						>
							{outcome(work)}
						</Table.Cell>
						{#if row.kind === 'factory'}
							<Table.Cell
								class="hidden text-right tabular-nums md:table-cell"
							>
								{work.runs}
							</Table.Cell>
						{/if}
						<Table.Cell class="text-right font-medium tabular-nums">
							<Hint
								text={priced(work) ? undefined : copy.partly_priced}
							>
								{money(work.total)}{priced(work) ? '' : '*'}
							</Hint>
						</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</section>
</div>
