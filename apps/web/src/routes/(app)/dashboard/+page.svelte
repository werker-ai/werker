<script lang="ts">
	import LiveIndicator from '#lib/components/live-indicator.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Chart from '#lib/components/ui/chart/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import {
		dashboard_copy,
		product,
		runs_copy,
	} from '#lib/messaging.js';
	import { watch_runs } from '#lib/runs.remote.js';
	import ActivityIcon from '@lucide/svelte/icons/activity';
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import CircleXIcon from '@lucide/svelte/icons/circle-x';
	import LoaderIcon from '@lucide/svelte/icons/loader';
	import type { RunStatus } from '@werkerai/domain';
	import { curveMonotoneX } from 'd3-shape';
	import { AreaChart } from 'layerchart';

	// Follows the database: the numbers, chart and list change as runs
	// are queued, progress and finish. Runs in progress and runs waiting
	// for the user are in the header on every page (RunActivity).
	const feed = watch_runs();
	const data = $derived(await feed);

	const count = (statuses: string[]) =>
		data.runs.filter((run) => statuses.includes(run.status)).length;

	const stats = $derived([
		{
			label: dashboard_copy.total,
			value: data.runs.length,
			icon: ActivityIcon,
		},
		{
			label: dashboard_copy.in_progress,
			value: count(['queued', 'running']),
			icon: LoaderIcon,
		},
		{
			label: dashboard_copy.done,
			value: count(['done']),
			icon: CircleCheckIcon,
		},
		{
			label: dashboard_copy.failed,
			value: count(['failed']),
			icon: CircleXIcon,
		},
	]);

	// Local calendar day, so a run late in the evening counts that day.
	const day_key = (date: Date) =>
		`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

	// Which chart series a run counts in. Queued and running are both
	// in progress; a run waiting for the user is not.
	const outcome = {
		done: 'done',
		failed: 'failed',
		cancelled: 'stopped',
		needs_input: 'waiting',
		queued: 'active',
		running: 'active',
	} as const satisfies Record<RunStatus, string>;

	// Runs queued per day for the last 14 days, split by outcome.
	const activity = $derived.by(() => {
		const days = Array.from({ length: 14 }, (_, index) => {
			const date = new Date();
			date.setHours(0, 0, 0, 0);
			date.setDate(date.getDate() - (13 - index));
			return {
				date,
				done: 0,
				failed: 0,
				stopped: 0,
				waiting: 0,
				active: 0,
			};
		});
		const by_day = new Map(
			days.map((day) => [day_key(day.date), day]),
		);
		for (const run of data.runs) {
			const day = by_day.get(day_key(new Date(run.queued_at)));
			if (day) day[outcome[run.status]] += 1;
		}
		return days;
	});

	type ActivityPoint = (typeof activity)[number];

	// The zinc theme's chart colours are greys; outcomes read better in
	// their own colours.
	const chart_config = {
		done: {
			label: dashboard_copy.done,
			color: 'oklch(0.696 0.17 162.48)',
		},
		failed: {
			label: dashboard_copy.failed,
			color: 'var(--destructive)',
		},
		stopped: {
			label: dashboard_copy.stopped,
			color: 'var(--muted-foreground)',
		},
		waiting: {
			label: dashboard_copy.waiting,
			color: 'oklch(0.769 0.188 70.08)',
		},
		active: {
			label: dashboard_copy.in_progress,
			color: 'oklch(0.623 0.214 259.8)',
		},
	} satisfies Chart.ChartConfig;

	// Stacked areas: one per run status.
	const activity_series = (
		['active', 'waiting', 'stopped', 'failed', 'done'] as const
	).map((key) => ({
		key,
		label: chart_config[key].label,
		value: (point: ActivityPoint) => point[key],
		color: chart_config[key].color,
	}));

	const recent = $derived(data.runs.slice(0, 5));
	const short_date = (value: Date) =>
		value.toLocaleDateString(undefined, {
			month: 'short',
			day: 'numeric',
		});
	const date_time = (value: string) =>
		new Date(value).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});
</script>

<svelte:head>
	<title>{dashboard_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={dashboard_copy.title}
		description={dashboard_copy.description}
	>
		{#snippet actions()}
			<LiveIndicator connected={feed.connected} />
		{/snippet}
	</PageHeader>

	<div class="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
		{#each stats as stat (stat.label)}
			<Card.Root class="gap-2">
				<Card.Header>
					<Card.Description>{stat.label}</Card.Description>
					<Card.Action>
						<stat.icon class="size-4 text-muted-foreground" />
					</Card.Action>
					<Card.Title class="text-3xl tabular-nums">
						{stat.value}
					</Card.Title>
				</Card.Header>
			</Card.Root>
		{/each}
	</div>

	{#if data.runs.length === 0}
		<Empty.Root class="border border-dashed">
			<Empty.Header>
				<Empty.Description>{dashboard_copy.empty}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else}
		<Card.Root>
			<Card.Header>
				<Card.Title>{dashboard_copy.activity}</Card.Title>
				<Card.Description>
					{dashboard_copy.activity_description}
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<Chart.Container
					config={chart_config}
					class="aspect-auto h-56 w-full"
				>
					<AreaChart
						data={activity}
						x="date"
						series={activity_series}
						seriesLayout="stack"
						legend
						props={{
							area: { curve: curveMonotoneX },
							xAxis: {
								rule: true,
								// Four labels, ending today, so they fit on a phone.
								ticks: activity
									.filter((_, index) => index % 4 === 1)
									.map((point) => point.date),
								format: (value: Date) => short_date(value),
							},
							yAxis: {
								grid: true,
								rule: true,
								format: (value: number) =>
									Number.isInteger(value) ? String(value) : '',
							},
							tooltip: {
								// The cards above give the totals.
								hideTotal: true,
								// Without a series key the rows are not dimmed
								// to follow the pointer; every count stays readable.
								item: { seriesKey: undefined },
								root: {
									variant: 'none',
									classes: {
										container:
											'bg-popover text-popover-foreground rounded-md border px-3 py-1.5 text-sm shadow-md',
									},
								},
								header: {
									format: (value: Date) => short_date(value),
								},
							},
						}}
					/>
				</Chart.Container>
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>{dashboard_copy.recent}</Card.Title>
				<Card.Action>
					<Button variant="outline" size="sm" href="/runs">
						{dashboard_copy.view_all}
					</Button>
				</Card.Action>
			</Card.Header>
			<Card.Content>
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head class="hidden sm:table-cell">
								{dashboard_copy.kind}
							</Table.Head>
							<Table.Head>{dashboard_copy.instructions}</Table.Head>
							<Table.Head>{dashboard_copy.status}</Table.Head>
							<Table.Head class="hidden text-end sm:table-cell">
								{dashboard_copy.queued}
							</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each recent as run (run.id)}
							<Table.Row class="relative">
								<Table.Cell class="hidden font-medium sm:table-cell">
									{run.is_workflow
										? runs_copy.workflow
										: runs_copy.agent}
								</Table.Cell>
								<Table.Cell
									class="max-w-48 truncate text-muted-foreground sm:max-w-xs"
								>
									<!-- The link covers the row, so the whole row opens the run. -->
									<a
										class="after:absolute after:inset-0 hover:text-foreground focus-visible:outline-none"
										href="/runs/{run.id}"
									>
										{run.instructions}
									</a>
								</Table.Cell>
								<Table.Cell>
									<RunStatusBadge status={run.status} />
								</Table.Cell>
								<Table.Cell
									class="hidden text-end text-muted-foreground sm:table-cell"
								>
									{date_time(run.queued_at)}
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</Card.Content>
		</Card.Root>
	{/if}
</div>
