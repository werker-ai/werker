<script lang="ts">
	import RunsView from '#lib/components/observability/runs-view.svelte';
	import { range_of } from '#lib/observability/range.js';
	import { page } from '$app/state';

	const range = $derived(range_of(page.url.searchParams));
</script>

<!-- A new range starts the list again from its newest page. -->
{#key range}
	<RunsView {range} />
{/key}
