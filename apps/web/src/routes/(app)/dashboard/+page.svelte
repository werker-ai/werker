<script lang="ts">
	import DashboardActivityChart from '#lib/components/dashboard/dashboard-activity-chart.svelte';
	import DashboardSaved from '#lib/components/dashboard/dashboard-saved.svelte';
	import {
		has_runs,
		week_stats,
	} from '#lib/components/dashboard/dashboard-stats.js';
	import LiveIndicator from '#lib/components/live-indicator.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { dashboard_copy, product } from '#lib/messaging.js';
	import { get_run_overview, watch_runs } from '#lib/runs.remote.js';
	import ActivityIcon from '@lucide/svelte/icons/activity';
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import CircleXIcon from '@lucide/svelte/icons/circle-x';
	import TimerIcon from '@lucide/svelte/icons/timer';
	import { onMount } from 'svelte';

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

	const stat_icons = {
		runs: ActivityIcon,
		success_rate: CircleCheckIcon,
		median: TimerIcon,
		failed: CircleXIcon,
	};

	const stats = $derived(
		week_stats(data.week).map((stat) => ({
			...stat,
			icon: stat_icons[stat.id],
		})),
	);

	const shown = $derived(has_runs(data));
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

	{#if !shown}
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
				<Card.Root class="gap-2 border-t-2 border-t-primary">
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

		<DashboardActivityChart days={data.days} />

		<DashboardSaved saved={data.saved} />
	{/if}
</div>
