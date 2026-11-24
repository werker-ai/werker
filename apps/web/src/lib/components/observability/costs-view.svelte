<!-- Werker: cost per agent, workflow and factory, in the style of the ported views. -->
<script lang="ts">
	import CostPart from '#lib/components/observability/cost-part.svelte';
	import StatTile from '#lib/components/observability/stat-tile.svelte';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { observability_copy as copy } from '#lib/messaging.js';
	import { money, number_crunch } from '#lib/observability-format.js';
	import { get_cost_rollups } from '#lib/observability.remote.js';
	import type {
		CostParts,
		CostRollup,
		ObservabilityRange,
	} from '@werkerai/domain';

	let { range }: { range: ObservabilityRange } = $props();

	const rollups = $derived(await get_cost_rollups(range));
	const total = $derived(rollups.total);

	const seconds = (parts: CostParts) =>
		parts.sandbox_seconds > 0
			? copy.seconds(number_crunch(Math.round(parts.sandbox_seconds)))
			: null;

	const calls = (parts: CostParts) =>
		parts.service_calls > 0
			? copy.calls_count(parts.service_calls)
			: null;

	const tables = $derived([
		{
			title: copy.by_agent,
			note: copy.by_agent_note,
			rows: rollups.agents,
			href: (row: CostRollup) => `/agents/${row.id}`,
		},
		{
			title: copy.by_workflow,
			note: null,
			rows: rollups.workflows,
			href: (row: CostRollup) => `/workflows/${row.id}`,
		},
		{
			title: copy.by_factory,
			note: null,
			rows: rollups.factories,
			href: (row: CostRollup) => `/factories/${row.id}`,
		},
	]);
</script>

<div class="grid gap-4">
	<p class="text-sm text-muted-foreground">
		{copy.costs_description}
	</p>

	<section
		class="grid grid-cols-2 gap-4 lg:grid-cols-4"
		aria-label={copy.total}
	>
		<StatTile
			label={copy.total}
			value={money(total.total)}
			detail={total.complete ? undefined : copy.incomplete}
		/>
		<StatTile
			label={copy.model_calls}
			value={money(total.model_cost)}
		/>
		<StatTile
			label={copy.sandbox_time}
			value={total.sandbox_cost === null
				? (seconds(total) ?? '0')
				: money(total.sandbox_cost)}
			detail={total.sandbox_cost === null
				? copy.no_price
				: (seconds(total) ?? undefined)}
		/>
		<StatTile
			label={copy.service_calls}
			value={total.service_cost === null
				? String(total.service_calls)
				: money(total.service_cost)}
			detail={total.service_cost === null
				? copy.no_price
				: (calls(total) ?? undefined)}
		/>
	</section>

	{#each tables as table (table.title)}
		<Card.Root class="pb-0">
			<Card.Header>
				<Card.Title>{table.title}</Card.Title>
				{#if table.note}
					<Card.Description>{table.note}</Card.Description>
				{/if}
			</Card.Header>
			<Card.Content class="px-0">
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>{copy.name}</Table.Head>
							<Table.Head class="text-right"
								>{copy.runs_head}</Table.Head
							>
							<Table.Head class="hidden text-right sm:table-cell"
								>{copy.turns}</Table.Head
							>
							<Table.Head class="text-right"
								>{copy.model_cost}</Table.Head
							>
							<Table.Head class="hidden text-right md:table-cell"
								>{copy.sandbox}</Table.Head
							>
							<Table.Head class="hidden text-right md:table-cell"
								>{copy.services}</Table.Head
							>
							<Table.Head class="text-right">{copy.total}</Table.Head>
							<Table.Head class="hidden text-right lg:table-cell"
								>{copy.stepped_in}</Table.Head
							>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each table.rows as row (row.id)}
							<Table.Row class="relative">
								<Table.Cell class="max-w-72 truncate font-medium">
									<a
										href={table.href(row)}
										class="after:absolute after:inset-0 hover:underline"
										>{row.name}</a
									>
								</Table.Cell>
								<Table.Cell class="text-right tabular-nums"
									>{row.runs}</Table.Cell
								>
								<Table.Cell
									class="hidden text-right tabular-nums sm:table-cell"
									>{number_crunch(row.turns)}</Table.Cell
								>
								<Table.Cell class="text-right tabular-nums"
									>{money(row.model_cost)}</Table.Cell
								>
								<Table.Cell
									class="hidden text-right tabular-nums md:table-cell"
								>
									<CostPart
										cost={row.sandbox_cost}
										amount={seconds(row)}
									/>
								</Table.Cell>
								<Table.Cell
									class="hidden text-right tabular-nums md:table-cell"
								>
									<CostPart
										cost={row.service_cost}
										amount={calls(row)}
									/>
								</Table.Cell>
								<Table.Cell
									class="text-right font-medium tabular-nums"
									title={row.complete ? undefined : copy.incomplete}
								>
									{money(row.total)}{row.complete ? '' : '*'}
								</Table.Cell>
								<Table.Cell
									class="hidden text-right tabular-nums lg:table-cell"
									title={copy.stepped_in_title(row.interventions)}
								>
									{row.interventions_per_run ?? '—'}
								</Table.Cell>
							</Table.Row>
						{:else}
							<Table.Row>
								<Table.Cell
									colspan={8}
									class="py-8 text-center text-muted-foreground"
								>
									{copy.no_rollups}
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</Card.Content>
		</Card.Root>
	{/each}
</div>
