<script lang="ts">
	import { get_analytics } from '#lib/admin.remote.js';
	import {
		chart_padding,
		chart_tooltip,
		series_colour,
		short_date,
	} from '#lib/chart-style.js';
	import {
		DataTable,
		type Column,
	} from '#lib/components/data-table/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Chart from '#lib/components/ui/chart/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { analytics_copy } from '#lib/messaging.js';
	import { compact_number } from '#lib/numbers.js';
	import type { PageViewCount } from '@werkerai/domain';
	import { BarChart } from 'layerchart';

	// Days are the viewer's own.
	const analytics = $derived(
		await get_analytics(
			Intl.DateTimeFormat().resolvedOptions().timeZone,
		),
	);

	const total_views = $derived(
		analytics.days.reduce((sum, day) => sum + day.views, 0),
	);

	const views_of = (list: readonly PageViewCount[], name: string) =>
		list.find((row) => row.name === name)?.views ?? 0;

	const percent = (part: number, whole: number) =>
		whole ? `${Math.round((part / whole) * 100)}%` : '–';

	const stats = $derived([
		{
			label: analytics_copy.views,
			value: compact_number(total_views),
			note: '',
		},
		{
			label: analytics_copy.visitors_per_day,
			// One decimal, so a quiet site does not read as none.
			value: compact_number(
				analytics.days.reduce((sum, day) => sum + day.visitors, 0) /
					Math.max(analytics.days.length, 1),
			),
			note: analytics_copy.visitors_per_day_note,
		},
		{
			label: analytics_copy.signed_in_share,
			value: percent(
				views_of(analytics.signed_in, 'signed_in'),
				total_views,
			),
			note: analytics_copy.signed_in_note,
		},
		{
			label: analytics_copy.referred_share,
			value: percent(
				analytics.referrers.reduce((sum, row) => sum + row.views, 0),
				total_views,
			),
			note: analytics_copy.referred_note,
		},
	]);

	// The day as a local date, so the axis labels it in the viewer's zone.
	const days = $derived(
		analytics.days.map((day) => {
			const [year, month, date] = day.date.split('-').map(Number);

			return { ...day, date: new Date(year, month - 1, date) };
		}),
	);

	type Day = (typeof days)[number];

	const chart_config = {
		views: {
			label: analytics_copy.chart_views,
			color: series_colour(0),
		},
		visitors: {
			label: analytics_copy.chart_visitors,
			color: series_colour(1),
		},
	} satisfies Chart.ChartConfig;

	const series = (['views', 'visitors'] as const).map((key) => ({
		key,
		label: chart_config[key].label,
		value: (day: Day) => day[key],
		color: chart_config[key].color,
	}));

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

	const device_names = new Map<string, string>(
		Object.entries(analytics_copy.device_names),
	);

	const signed_in_names = new Map<string, string>(
		Object.entries(analytics_copy.signed_in_names),
	);

	/** A table's columns: the value, its views, visitors and share. */
	const columns_for = (
		label: string,
		names: Map<string, string> | null,
		mono: boolean,
	): Column<PageViewCount>[] => [
		{
			key: 'name',
			label,
			sort: (row) => row.name,
			text: (row) => names?.get(row.name) ?? row.name,
			cell_class: mono
				? 'font-mono text-xs break-all'
				: 'font-medium',
		},
		{
			key: 'views',
			label: analytics_copy.views_column,
			sort: (row) => row.views,
			text: (row) => compact_number(row.views),
			class: 'text-end',
			cell_class: 'tabular-nums',
		},
		{
			key: 'visitors',
			label: analytics_copy.visitors_column,
			sort: (row) => row.visitors,
			text: (row) => compact_number(row.visitors),
			class: 'hidden text-end sm:table-cell',
			cell_class: 'tabular-nums',
		},
		{
			key: 'share',
			label: analytics_copy.share,
			sort: (row) => row.views,
			text: (row) => percent(row.views, total_views),
			class: 'text-end',
			cell_class: 'tabular-nums text-muted-foreground',
		},
	];

	const tables = $derived([
		{
			title: analytics_copy.pages,
			label: analytics_copy.pages_label,
			rows: analytics.pages,
			columns: columns_for(analytics_copy.page, null, true),
			empty: analytics_copy.none,
		},
		{
			title: analytics_copy.referrers,
			label: analytics_copy.referrers_label,
			rows: analytics.referrers,
			columns: columns_for(analytics_copy.referrer, null, true),
			empty: analytics_copy.none,
		},
		{
			title: analytics_copy.devices,
			label: analytics_copy.devices_label,
			rows: analytics.devices,
			columns: columns_for(
				analytics_copy.device,
				device_names,
				false,
			),
			empty: analytics_copy.none,
		},
		{
			title: analytics_copy.browsers,
			label: analytics_copy.browsers_label,
			rows: analytics.browsers,
			columns: columns_for(analytics_copy.browser, null, false),
			empty: analytics_copy.none,
		},
		{
			title: analytics_copy.signed_in,
			label: analytics_copy.signed_in_label,
			rows: analytics.signed_in,
			columns: columns_for(
				analytics_copy.visitor,
				signed_in_names,
				false,
			),
			empty: analytics_copy.none,
		},
		{
			title: analytics_copy.countries,
			label: analytics_copy.countries_label,
			rows: analytics.countries,
			columns: columns_for(analytics_copy.country, null, false),
			empty: analytics_copy.no_countries,
		},
	]);
</script>

<div class="grid gap-4">
	<p class="max-w-3xl text-sm text-muted-foreground">
		{analytics_copy.description}
	</p>

	{#if total_views === 0}
		<Empty.Root class="border border-dashed">
			<Empty.Header>
				<Empty.Description>{analytics_copy.empty}</Empty.Description>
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
						{#if stat.note}
							<Card.Description class="text-xs">
								{stat.note}
							</Card.Description>
						{/if}
					</Card.Header>
				</Card.Root>
			{/each}
		</div>

		<Card.Root>
			<Card.Header>
				<Card.Title>{analytics_copy.chart}</Card.Title>
				<Card.Description
					>{analytics_copy.chart_note}</Card.Description
				>
			</Card.Header>
			<Card.Content>
				<Chart.Container
					config={chart_config}
					class="aspect-auto h-64 w-full"
				>
					<BarChart
						data={days}
						x="date"
						{series}
						seriesLayout="group"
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
								format: (value: number) => compact_number(value),
							},
							tooltip: {
								...tooltip,
								item: {
									...tooltip.item,
									format: (value: number) => compact_number(value),
								},
							},
						}}
					/>
				</Chart.Container>
			</Card.Content>
		</Card.Root>

		<div class="grid gap-4 xl:grid-cols-2">
			{#each tables as table (table.title)}
				<div class="grid content-start gap-2">
					<h3 class="text-sm font-medium">{table.title}</h3>
					<div class="overflow-hidden rounded-xl border bg-card">
						<DataTable
							rows={[...table.rows]}
							columns={table.columns}
							key={(row) => row.name}
							label={table.label}
							noun={analytics_copy.noun}
						>
							{#snippet empty()}
								<Empty.Root>
									<Empty.Header>
										<Empty.Description
											>{table.empty}</Empty.Description
										>
									</Empty.Header>
								</Empty.Root>
							{/snippet}
						</DataTable>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
