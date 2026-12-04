<script lang="ts">
	import RunsView from '#lib/components/observability/runs-view.svelte';
	import { range_of } from '#lib/observability/range.js';
	import { page } from '$app/state';
</script>

<RunsView range={range_of(page.url.searchParams)} />
