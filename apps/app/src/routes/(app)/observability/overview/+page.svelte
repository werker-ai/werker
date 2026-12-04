<script lang="ts">
	import OverviewView from '#lib/components/observability/overview-view.svelte';
	import { range_of } from '#lib/observability/range.js';
	import { viewer_time_zone } from '#lib/time-zone.js';
	import { page } from '$app/state';
</script>

<OverviewView
	range={range_of(page.url.searchParams)}
	time_zone={viewer_time_zone()}
/>
