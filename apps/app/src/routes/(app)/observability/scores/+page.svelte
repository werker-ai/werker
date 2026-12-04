<script lang="ts">
	import ScoresView from '#lib/components/scores/view.svelte';
	import { range_of } from '#lib/observability/range.js';
	import { page } from '$app/state';

	let { data } = $props();
</script>

<ScoresView
	range={range_of(page.url.searchParams)}
	can_edit={data.can_edit_scores}
/>
