<script lang="ts">
	import CostsView from '#lib/components/observability/costs/view.svelte';
	import { range_of } from '#lib/observability/range.js';
	import { page } from '$app/state';
</script>

<CostsView range={range_of(page.url.searchParams)} />
