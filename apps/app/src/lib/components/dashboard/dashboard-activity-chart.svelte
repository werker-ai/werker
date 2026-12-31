<script lang="ts">
	import { status_colours } from '#lib/charts/style.js';
	import ChartKindToggle from '#lib/components/charts/chart-kind-toggle.svelte';
	import DayChart from '#lib/components/charts/day-chart.svelte';
	import {
		activity_points,
		type ActivityPoint,
	} from '#lib/components/dashboard/dashboard-stats.js';
	import { dashboard_copy } from '#lib/messaging.js';
	import type { RunOverview } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';

	/** Runs queued per day, stacked by how they stand now. */
	let { days }: { days: RunOverview['days'] } = $props();

	const activity = $derived(activity_points(days));

	// Stacked, one layer per outcome, done at the bottom; each takes its
	// status colour from the theme.
	const activity_series = (
		[
			['done', dashboard_copy.done],
			['failed', dashboard_copy.failed],
			['stopped', dashboard_copy.stopped],
			['waiting', dashboard_copy.waiting],
			['active', dashboard_copy.in_progress],
		] as const
	).map(([key, label]) => ({
		key,
		label,
		value: (point: ActivityPoint) => point[key],
		color: status_colours[key],
	}));
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{dashboard_copy.activity}</Card.Title>
		<Card.Description>
			{dashboard_copy.activity_description}
		</Card.Description>
		<Card.Action class="flex items-center gap-2">
			<ChartKindToggle />
			<Button variant="outline" size="sm" href="/runs">
				{dashboard_copy.view_runs}
			</Button>
		</Card.Action>
	</Card.Header>
	<Card.Content>
		<DayChart
			data={activity}
			series={activity_series}
			format={(value) =>
				Number.isInteger(value) ? String(value) : ''
			}
		/>
	</Card.Content>
</Card.Root>
