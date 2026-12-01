<script lang="ts">
	import DocGraph from '#lib/components/docs/graph.svelte';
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

<div class="mx-auto grid max-w-6xl gap-6 px-5 py-8 lg:px-10">
	<div>
		<h1 class="font-display text-4xl font-semibold tracking-tight">
			{copy.title}
		</h1>
		<p class="mt-2 text-muted-foreground">{copy.description}</p>
	</div>
	<DocGraph groups={data.groups} edges={data.edges} />
</div>
