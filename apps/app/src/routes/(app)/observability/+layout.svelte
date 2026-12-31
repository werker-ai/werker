<script lang="ts">
	import RangeSelect from '#lib/components/observability/range-select.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import { observability_sections } from '#lib/components/shell/nav-items.js';
	import {
		observability_copy as copy,
		product,
	} from '#lib/messaging.js';
	import { range_of } from '#lib/observability/range.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	let { children } = $props();

	const section = $derived(
		observability_sections.find(
			(item) => page.route.id === `/(app)/observability/${item.slug}`,
		),
	);

	// The range is in the address, so a link reopens it and every
	// section keeps it.
	const range = $derived(range_of(page.url.searchParams));

	function choose(next: string) {
		const url = new URL(page.url.href);

		url.searchParams.set('range', next);
		void goto(url, { replace: true, reset: false });
	}
</script>

<svelte:head>
	<title>
		{section ? `${section.title} | ` : ''}{copy.title} |
		{product.name}
	</title>
</svelte:head>

<!-- Each section is its own page; the sidebar lists them under Observability. -->
<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader title={section?.title ?? copy.title}>
		{#snippet actions()}
			<RangeSelect bind:value={() => range, choose} />
		{/snippet}
	</PageHeader>

	{@render children()}
</div>
