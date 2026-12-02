<script lang="ts">
	import { get_usage } from '#lib/remote/admin.remote.js';
	import {
		chart_padding,
		chart_tooltip,
		series_colour,
		short_date,
	} from '#lib/charts/style.js';
	import RunStatusBadge from '#lib/components/run/run-status-badge.svelte';
	import { usage_copy } from '#lib/messaging.js';
	import {
		axis_cost,
		money,
		number_crunch,
	} from '#lib/observability/format.js';
	import { run_title } from '#lib/run/feed.js';
	import { model_cost_unknown } from '@werkerai/rules';
	import * as Card from '@werkerai/ui/card';
	import * as Chart from '@werkerai/ui/chart';
	import * as Empty from '@werkerai/ui/empty';
	import * as Table from '@werkerai/ui/table';
	import { BarChart } from 'layerchart';

	// Days are the viewer's own.
	const usage = $derived(
		await get_usage(Intl.DateTimeFormat().resolvedOptions().timeZone),
	);

	const total = $derived({
		cost: usage.models.reduce((sum, model) => sum + model.cost, 0),
		input: usage.models.reduce(
			(sum, model) => sum + model.input_tokens,
			0,
		),
		output: usage.models.reduce(
			(sum, model) => sum + model.output_tokens,
			0,
		),
		runs: usage.days.reduce((sum, day) => sum + day.runs, 0),
	});

	const stats = $derived([
		{ label: usage_copy.cost, value: money(total.cost) },
		{ label: usage_copy.input, value: number_crunch(total.input) },
		{ label: usage_copy.output, value: number_crunch(total.output) },
		{ label: usage_copy.runs, value: String(total.runs) },
	]);

	// The day as a local date, so the axis labels it in the viewer's zone.
	const days = $derived(
		usage.days.map((day) => {
			const [year, month, date] = day.date.split('-').map(Number);

			return { ...day, date: new Date(year, month - 1, date) };
		}),
	);

	type Day = (typeof days)[number];

	const token_config = {
		input_tokens: {
			label: usage_copy.input,
			color: series_colour(0),
		},
		output_tokens: {
			label: usage_copy.output,
			color: series_colour(1),
		},
	} satisfies Chart.ChartConfig;

	const token_series = (
		['input_tokens', 'output_tokens'] as const
	).map((key) => ({
		key,
		label: token_config[key].label,
		value: (day: Day) => day[key],
		color: token_config[key].color,
	}));

	const cost_config = {
		cost: { label: usage_copy.run_cost, color: series_colour(2) },
	} satisfies Chart.ChartConfig;

	const cost_series = [
		{
			key: 'cost',
			label: cost_config.cost.label,
			value: (day: Day) => day.cost,
			color: cost_config.cost.color,
		},
	];

	// A label every fifth day, ending today, so they fit on a phone.
	const ticks = $derived(
		days
			.filter((_, index) => (days.length - 1 - index) % 5 === 0)
			.map((day) => day.date),
	);

	const tooltip = {
		...chart_tooltip,
		header: { format: (value: Date) => short_date(value) },
	};
</script>

<div class="grid gap-4">
	<p class="text-sm text-muted-foreground">
		{usage_copy.description}
	</p>

	{#if usage.models.length === 0}
		<Empty.Root class="border border-dashed">
			<Empty.Header>
				<Empty.Description>{usage_copy.empty}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else}
		<div class="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
			{#each stats as stat (stat.label)}
				<Card.Root class="gap-2">
					<Card.Header>
						<Card.Description>{stat.label}</Card.Description>
						<Card.Title class="text-2xl tabular-nums sm:text-3xl">
							{stat.value}
						</Card.Title>
					</Card.Header>
				</Card.Root>
			{/each}
		</div>

		<div class="grid gap-4 xl:grid-cols-2">
			<Card.Root>
				<Card.Header>
					<Card.Title>{usage_copy.tokens_chart}</Card.Title>
					<Card.Description>{usage_copy.chart_note}</Card.Description>
				</Card.Header>
				<Card.Content>
					<Chart.Container
						config={token_config}
						class="aspect-auto h-56 w-full"
					>
						<BarChart
							data={days}
							x="date"
							series={token_series}
							seriesLayout="stack"
							bandPadding={0.3}
							padding={chart_padding}
							legend
							props={{
								bars: { radius: 2, strokeWidth: 0 },
								xAxis: {
									rule: true,
									ticks,
									format: (value: Date) => short_date(value),
								},
								yAxis: {
									grid: true,
									rule: true,
									format: (value: number) => number_crunch(value),
								},
								tooltip: {
									...tooltip,
									item: {
										...tooltip.item,
										format: (value: number) => number_crunch(value),
									},
								},
							}}
						/>
					</Chart.Container>
				</Card.Content>
			</Card.Root>

			<Card.Root>
				<Card.Header>
					<Card.Title>{usage_copy.cost_chart}</Card.Title>
					<Card.Description>{usage_copy.chart_note}</Card.Description>
				</Card.Header>
				<Card.Content>
					<Chart.Container
						config={cost_config}
						class="aspect-auto h-56 w-full"
					>
						<BarChart
							data={days}
							x="date"
							series={cost_series}
							bandPadding={0.3}
							padding={chart_padding}
							legend
							props={{
								bars: { radius: 2, strokeWidth: 0 },
								xAxis: {
									rule: true,
									ticks,
									format: (value: Date) => short_date(value),
								},
								yAxis: {
									grid: true,
									rule: true,
									format: (value: number) => axis_cost(value),
								},
								tooltip: {
									...tooltip,
									item: {
										...tooltip.item,
										format: (value: number) => money(value),
									},
								},
							}}
						/>
					</Chart.Container>
				</Card.Content>
			</Card.Root>
		</div>

		<div class="grid gap-4">
			<Card.Root>
				<Card.Header>
					<Card.Title>{usage_copy.by_model}</Card.Title>
				</Card.Header>
				<Card.Content>
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head>{usage_copy.model}</Table.Head>
								<Table.Head class="text-end"
									>{usage_copy.model_runs}</Table.Head
								>
								<Table.Head class="text-end">
									{usage_copy.input}
								</Table.Head>
								<Table.Head class="hidden text-end sm:table-cell">
									{usage_copy.cached}
								</Table.Head>
								<Table.Head class="text-end">
									{usage_copy.output}
								</Table.Head>
								<Table.Head class="text-end">
									{usage_copy.run_cost}
								</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each usage.models as model (model.model)}
								<Table.Row>
									<Table.Cell class="font-mono text-xs">
										{model.model}
									</Table.Cell>
									<Table.Cell class="text-end tabular-nums">
										{model.runs}
									</Table.Cell>
									<Table.Cell class="text-end tabular-nums">
										{number_crunch(model.input_tokens)}
									</Table.Cell>
									<Table.Cell
										class="hidden text-end tabular-nums sm:table-cell"
									>
										{number_crunch(model.cache_read_tokens)}
									</Table.Cell>
									<Table.Cell class="text-end tabular-nums">
										{number_crunch(model.output_tokens)}
									</Table.Cell>
									{#if model_cost_unknown(model)}
										<Table.Cell
											class="text-end text-muted-foreground"
											title={usage_copy.cost_unknown_note}
										>
											{usage_copy.cost_unknown}
										</Table.Cell>
									{:else}
										<Table.Cell class="text-end tabular-nums">
											{money(model.cost)}
										</Table.Cell>
									{/if}
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</Card.Content>
			</Card.Root>

			<Card.Root>
				<Card.Header>
					<Card.Title>{usage_copy.top_runs}</Card.Title>
				</Card.Header>
				<Card.Content>
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head>{usage_copy.run}</Table.Head>
								<Table.Head class="hidden sm:table-cell"></Table.Head>
								<Table.Head class="text-end">
									{usage_copy.tokens}
								</Table.Head>
								<Table.Head class="text-end">
									{usage_copy.run_cost}
								</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each usage.runs as run (run.id)}
								<Table.Row class="relative">
									<Table.Cell class="max-w-48 truncate sm:max-w-xs">
										<!-- The link covers the row, so the whole row opens the run. -->
										<a
											class="after:absolute after:inset-0 focus-visible:outline-none"
											href="/runs/{run.id}"
										>
											{run_title({
												workflow_name: run.name,
												agent_name: null,
												instructions: run.instructions,
											})}
										</a>
									</Table.Cell>
									<Table.Cell class="hidden sm:table-cell">
										<RunStatusBadge status={run.status} />
									</Table.Cell>
									<Table.Cell class="text-end tabular-nums">
										{number_crunch(
											run.input_tokens + run.output_tokens,
										)}
									</Table.Cell>
									<Table.Cell class="text-end tabular-nums">
										{money(run.cost)}
									</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</Card.Content>
			</Card.Root>
		</div>
	{/if}
</div>
