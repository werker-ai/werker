<!-- Ported from my-pi's pi-observability (views/overview-view.svelte). -->
<script lang="ts">
	import { series_colour } from '#lib/charts/style.js';
	import ChartKindToggle from '#lib/components/charts/chart-kind-toggle.svelte';
	import DayChart from '#lib/components/charts/day-chart.svelte';
	import WorkMetrics from '#lib/components/metrics/work-metrics.svelte';
	import FailuresList from '#lib/components/observability/failures-list.svelte';
	import RunsTable from '#lib/components/observability/runs-table.svelte';
	import StatTile from '#lib/components/observability/stat-tile.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		day_date,
		duration,
		fill_days,
		money,
		number_crunch,
		percent,
		ratio,
	} from '#lib/observability/format.js';
	import { get_overview } from '#lib/remote/observability.remote.js';
	import { page } from '$app/state';
	import ActivityIcon from '@lucide/svelte/icons/activity';
	import type { ObservabilityRange } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Empty from '@werkerai/ui/empty';

	let {
		range,
		time_zone,
	}: {
		range: ObservabilityRange;
		time_zone: string;
	} = $props();

	const overview = $derived(await get_overview({ range, time_zone }));
	const totals = $derived(overview.totals);
	const range_label = $derived(copy.ranges[range].toLowerCase());

	const daily = $derived(
		fill_days(overview.daily, overview.since, (day) => ({
			day,
			runs: 0,
			turns: 0,
			tool_calls: 0,
			tool_errors: 0,
			input_tokens: 0,
			output_tokens: 0,
			cache_read_tokens: 0,
			cache_write_tokens: 0,
			cost_usd: 0,
		})),
	);

	type Day = (typeof daily)[number] & { date: Date };

	const days = $derived(
		daily.map((row) => ({ ...row, date: day_date(row.day) })),
	);

	const cost_series = [
		{
			key: 'cost',
			label: copy.cost,
			value: (day: Day) => day.cost_usd,
			color: series_colour(0),
		},
	];

	const turn_series = [
		{
			key: 'turns',
			label: copy.turns,
			value: (day: Day) => day.turns,
			color: series_colour(0),
		},
	];

	const cache_share = $derived(
		percent(
			totals.cache_read_tokens,
			totals.cache_read_tokens +
				totals.cache_write_tokens +
				totals.input_tokens,
		),
	);
</script>

<div class="grid gap-4">
	{#if totals.runs === 0}
		<Empty.Root class="min-h-[50vh]">
			<Empty.Header>
				<Empty.Media variant="icon"><ActivityIcon /></Empty.Media>
				<Empty.Title>{copy.no_activity(range_label)}</Empty.Title>
				<Empty.Description>{copy.no_activity_hint}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else}
		<WorkMetrics scope={{ kind: 'workspace' }} {range} />
		<section
			class="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6"
			aria-label={copy.totals}
		>
			<StatTile
				label={copy.cost}
				value={money(totals.cost_usd)}
				detail={copy.runs_count(totals.runs)}
			/>
			<StatTile
				label={copy.turns}
				value={number_crunch(totals.turns)}
				detail={copy.per_run(ratio(totals.turns, totals.runs))}
			/>
			<StatTile
				label={copy.tool_calls}
				value={number_crunch(totals.tool_calls)}
				detail={copy.per_turn(ratio(totals.tool_calls, totals.turns))}
			/>
			<StatTile
				label={copy.tool_errors}
				value={percent(totals.tool_errors, totals.tool_calls)}
				detail={copy.failed_calls(number_crunch(totals.tool_errors))}
				tone={
					totals.tool_errors / Math.max(1, totals.tool_calls) > 0.05
						? 'destructive'
						: 'default'
				}
			/>
			<StatTile
				label={copy.tokens}
				value={number_crunch(
					totals.input_tokens + totals.output_tokens,
				)}
				detail={copy.cache_share(cache_share)}
			/>
			<StatTile
				label={copy.latency_p50}
				value={duration(totals.provider_p50_ms)}
				detail={
					totals.provider_p95_ms === null
						? copy.no_timed
						: copy.p95(duration(totals.provider_p95_ms))
				}
			/>
		</section>

		<section class="grid gap-4 lg:grid-cols-2">
			<Card.Root>
				<Card.Header>
					<Card.Title>{copy.cost_per_day}</Card.Title>
					<Card.Description>
						{copy.cost_per_day_note}
					</Card.Description>
					<Card.Action><ChartKindToggle /></Card.Action>
				</Card.Header>
				<Card.Content>
					<DayChart data={days} series={cost_series} format={money} />
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Header>
					<Card.Title>{copy.turns_per_day}</Card.Title>
					<Card.Description>
						{copy.turns_per_day_note}
					</Card.Description>
					<Card.Action><ChartKindToggle /></Card.Action>
				</Card.Header>
				<Card.Content>
					<DayChart
						data={days}
						series={turn_series}
						format={(value) => number_crunch(value)}
					/>
				</Card.Content>
			</Card.Root>
		</section>

		<section
			class="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
		>
			<Card.Root class="pb-0">
				<Card.Header>
					<Card.Title>{copy.recent_failures}</Card.Title>
					<Card.Description>
						{copy.recent_failures_note}
					</Card.Description>
					<Card.Action>
						<Button
							variant="ghost"
							size="sm"
							href={`/observability/tools${page.url.search}#failures`}
						>
							{copy.all_failures}
						</Button>
					</Card.Action>
				</Card.Header>
				<Card.Content class="border-t px-0">
					<FailuresList failures={overview.failures} />
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Header>
					<Card.Title>{copy.recent_runs}</Card.Title>
					<Card.Description>
						{copy.recent_runs_note(range_label)}
					</Card.Description>
					<Card.Action>
						<Button
							variant="ghost"
							size="sm"
							href={`/observability/runs${page.url.search}`}
						>
							{copy.all_runs}
						</Button>
					</Card.Action>
				</Card.Header>
				<Card.Content class="px-0">
					<RunsTable runs={overview.runs} show_model={false} />
				</Card.Content>
			</Card.Root>
		</section>
	{/if}
</div>
