<script lang="ts">
	import LiveIndicator from '#lib/components/live-indicator.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Chart from '#lib/components/ui/chart/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { format_duration, parse_time } from '#lib/duration.js';
	import { dashboard_copy, product } from '#lib/messaging.js';
	import {
		get_run_overview,
		rerun_run,
		watch_runs,
	} from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ActivityIcon from '@lucide/svelte/icons/activity';
	import BotIcon from '@lucide/svelte/icons/bot';
	import ChartAreaIcon from '@lucide/svelte/icons/chart-area';
	import ChartColumnIcon from '@lucide/svelte/icons/chart-column';
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import CircleXIcon from '@lucide/svelte/icons/circle-x';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import TimerIcon from '@lucide/svelte/icons/timer';
	import WorkflowIcon from '@lucide/svelte/icons/workflow';
	import type { RunOverview } from '@werkerai/domain';
	import { curveMonotoneX } from 'd3-shape';
	import { AreaChart, BarChart } from 'layerchart';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';

	// Counted in the database, so the numbers hold however many runs
	// there are. Days are the viewer's own. Runs in progress and runs
	// waiting for the user are in the header on every page (RunActivity).
	const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const data = $derived(await get_run_overview(time_zone));

	// Stays current through the stream every page already holds: when
	// the tenant's runs change, the numbers are read again. No second
	// connection is opened for the dashboard.
	const feed = watch_runs();
	onMount(() => {
		const changes = feed[Symbol.asyncIterator]();
		void (async () => {
			try {
				// The first value is the list as it is now, not a change.
				let first = true;
				for (;;) {
					const next = await changes.next();
					if (next.done) return;
					if (!first) void get_run_overview(time_zone).refresh();
					first = false;
				}
			} catch {
				// The stream failed for good; the page keeps what it has.
			}
		})();
		return () => void changes.return?.(undefined);
	});

	const ended = $derived(data.week.done + data.week.failed);
	const stats = $derived([
		{
			label: dashboard_copy.week_runs,
			value: String(data.week.runs),
			note: '',
			icon: ActivityIcon,
		},
		{
			label: dashboard_copy.success_rate,
			value:
				ended > 0
					? `${Math.round((data.week.done / ended) * 100)}%`
					: dashboard_copy.none,
			note:
				ended > 0
					? dashboard_copy.success_note(data.week.done, ended)
					: '',
			icon: CircleCheckIcon,
		},
		{
			label: dashboard_copy.median,
			value:
				data.week.median_seconds === null
					? dashboard_copy.none
					: format_duration(data.week.median_seconds * 1000),
			note: dashboard_copy.median_note,
			icon: TimerIcon,
		},
		{
			label: dashboard_copy.failed_week,
			value: String(data.week.failed),
			note: '',
			icon: CircleXIcon,
		},
	]);

	// The day as a local date, so the axis labels it in the viewer's zone.
	const activity = $derived(
		data.days.map((day) => {
			const [year, month, date] = day.date.split('-').map(Number);
			return { ...day, date: new Date(year, month - 1, date) };
		}),
	);
	const has_runs = $derived(
		data.week.runs > 0 ||
			data.saved.length > 0 ||
			data.days.some(
				(day) =>
					day.done +
						day.failed +
						day.stopped +
						day.waiting +
						day.active >
					0,
			),
	);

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

	// How the activity chart is drawn. The choice is the viewer's and is
	// kept in this browser; storage can be unavailable, so it is optional.
	type ChartKind = 'area' | 'bars';
	const chart_kind_key = 'werker:dashboard-chart';
	function stored_chart_kind(): ChartKind {
		try {
			return localStorage.getItem(chart_kind_key) === 'bars'
				? 'bars'
				: 'area';
		} catch {
			return 'area';
		}
	}
	let chart_kind = $state<ChartKind>(stored_chart_kind());
	function choose_chart_kind(value: string) {
		// Clicking the chosen one again sends an empty value; keep it.
		if (value !== 'area' && value !== 'bars') return;
		chart_kind = value;
		try {
			localStorage.setItem(chart_kind_key, value);
		} catch {
			// Not kept; the choice still holds for this visit.
		}
	}

	// Stacked, one layer per outcome, done at the bottom.
	const activity_series = (
		['done', 'failed', 'stopped', 'waiting', 'active'] as const
	).map((key) => ({
		key,
		label: chart_config[key].label,
		value: (point: ActivityPoint) => point[key],
		color: chart_config[key].color,
	}));

	const short_date = (value: Date) =>
		value.toLocaleDateString(undefined, {
			month: 'short',
			day: 'numeric',
		});

	// The same tooltip for both ways of drawing the chart.
	const chart_tooltip = {
		// The cards above give the totals.
		hideTotal: true,
		// Without a series key the rows are not dimmed
		// to follow the pointer; every count stays readable.
		item: { seriesKey: undefined },
		root: {
			variant: 'none' as const,
			classes: {
				container:
					'bg-popover text-popover-foreground rounded-md border px-3 py-1.5 text-sm shadow-md',
			},
		},
		header: {
			format: (value: Date) => short_date(value),
		},
	};
	const date_time = (value: string) =>
		new Date(parse_time(value)).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});

	type Saved = RunOverview['saved'][number];
	const saved_href = (item: Saved) =>
		item.kind === 'workflow'
			? `/workflows/${item.id}`
			: `/agents/${item.id}`;
	const can_run = (item: Saved) =>
		item.kind === 'workflow'
			? page.data.run_permissions.run_workflow
			: page.data.run_permissions.run_agent;

	// The saved item being started, so its button shows it and the
	// others wait.
	let starting = $state<string | null>(null);
	async function run_again(item: Saved) {
		if (!item.last_run_id) return;
		starting = item.id;
		try {
			await goto(`/runs/${await rerun_run(item.last_run_id)}`);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		} finally {
			starting = null;
		}
	}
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

	{#if !has_runs}
		<Empty.Root class="border border-dashed">
			<Empty.Header>
				<Empty.Description>{dashboard_copy.empty}</Empty.Description>
			</Empty.Header>
			<Empty.Content>
				<Button size="sm" href="/new">{product.tagline}</Button>
			</Empty.Content>
		</Empty.Root>
	{:else}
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
						{#if stat.note}
							<p class="text-xs text-muted-foreground">{stat.note}</p>
						{/if}
					</Card.Header>
				</Card.Root>
			{/each}
		</div>

		<Card.Root>
			<Card.Header>
				<Card.Title>{dashboard_copy.activity}</Card.Title>
				<Card.Description>
					{dashboard_copy.activity_description}
				</Card.Description>
				<Card.Action class="flex items-center gap-2">
					<ToggleGroup.Root
						type="single"
						variant="outline"
						size="sm"
						value={chart_kind}
						onValueChange={choose_chart_kind}
						aria-label={dashboard_copy.chart_kind}
					>
						<ToggleGroup.Item
							value="area"
							aria-label={dashboard_copy.chart_area}
							title={dashboard_copy.chart_area}
						>
							<ChartAreaIcon />
						</ToggleGroup.Item>
						<ToggleGroup.Item
							value="bars"
							aria-label={dashboard_copy.chart_bars}
							title={dashboard_copy.chart_bars}
						>
							<ChartColumnIcon />
						</ToggleGroup.Item>
					</ToggleGroup.Root>
					<Button variant="outline" size="sm" href="/runs">
						{dashboard_copy.view_runs}
					</Button>
				</Card.Action>
			</Card.Header>
			<Card.Content>
				<Chart.Container
					config={chart_config}
					class="aspect-auto h-56 w-full"
				>
					{#if chart_kind === 'area'}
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
								tooltip: chart_tooltip,
							}}
						/>
					{:else}
						<BarChart
							data={activity}
							x="date"
							series={activity_series}
							seriesLayout="stack"
							bandPadding={0.3}
							legend
							props={{
								bars: { radius: 2, strokeWidth: 0 },
								xAxis: {
									rule: true,
									format: (value: Date) => short_date(value),
								},
								yAxis: {
									grid: true,
									rule: true,
									format: (value: number) =>
										Number.isInteger(value) ? String(value) : '',
								},
								tooltip: chart_tooltip,
							}}
						/>
					{/if}
				</Chart.Container>
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>{dashboard_copy.saved}</Card.Title>
				<Card.Description>
					{dashboard_copy.saved_description}
				</Card.Description>
			</Card.Header>
			<Card.Content>
				{#if data.saved.length === 0}
					<p class="text-sm text-muted-foreground">
						{dashboard_copy.saved_empty}
					</p>
				{:else}
					<ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
						{#each data.saved as item (item.id)}
							<li
								class="relative grid gap-3 rounded-lg border p-3 hover:bg-accent/40"
							>
								<div class="flex min-w-0 items-center gap-2">
									{#if item.kind === 'workflow'}
										<WorkflowIcon
											class="size-4 shrink-0 text-muted-foreground"
										/>
									{:else}
										<BotIcon
											class="size-4 shrink-0 text-muted-foreground"
										/>
									{/if}
									<!-- The link covers the tile; the button sits above it. -->
									<a
										class="truncate text-sm font-medium after:absolute after:inset-0 focus-visible:outline-none"
										href={saved_href(item)}
									>
										{item.name}
									</a>
									<span
										class="ms-auto shrink-0 text-xs text-muted-foreground tabular-nums"
									>
										{dashboard_copy.run_count(item.run_count)}
									</span>
								</div>
								<div
									class="flex min-h-8 items-center justify-between gap-2 text-xs text-muted-foreground"
								>
									{#if item.last_run_id && item.last_run_status && item.last_run_at}
										<span class="flex min-w-0 items-center gap-2">
											<RunStatusBadge status={item.last_run_status} />
											<span class="truncate">
												{date_time(item.last_run_at)}
											</span>
										</span>
										{#if can_run(item)}
											<Button
												variant="outline"
												size="sm"
												class="relative z-1"
												disabled={starting !== null}
												onclick={() => run_again(item)}
											>
												<RotateCwIcon />
												{starting === item.id
													? dashboard_copy.starting
													: dashboard_copy.run_again}
											</Button>
										{/if}
									{:else}
										{dashboard_copy.never_run}
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</Card.Content>
		</Card.Root>
	{/if}
</div>
