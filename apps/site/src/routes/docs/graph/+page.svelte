<script lang="ts">
	import DocGraph from '#lib/components/docs/doc-graph.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { docs_copy } from '#lib/messaging.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const copy = docs_copy.graph;
</script>

<Seo
	title={copy.title}
	description={copy.description}
	path="/docs/graph"
/>

<main>
	<h1 class="font-display text-4xl font-semibold tracking-tight">
		{copy.title}
	</h1>
	<p class="mt-3 max-w-2xl text-muted-foreground">
		{copy.description}
		{copy.help}
	</p>
	<DocGraph docs={data.docs} edges={data.edges} />
</main>
