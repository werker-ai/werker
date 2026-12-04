<script lang="ts">
	import ToolsView from '#lib/components/observability/tools-view.svelte';
	import { range_of } from '#lib/observability/range.js';
	import { page } from '$app/state';
</script>

<ToolsView range={range_of(page.url.searchParams)} />
