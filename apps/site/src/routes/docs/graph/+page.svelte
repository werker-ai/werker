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

<!-- The graph fills what the top bar leaves. -->
<div class="flex h-[calc(100dvh-3.5rem)] flex-col">
	<div class="px-5 py-4 lg:px-10">
		<h1 class="font-display text-2xl font-semibold tracking-tight">
			{copy.title}
		</h1>
		<p class="mt-1 text-sm text-muted-foreground">
			{copy.description}
			{copy.help}
		</p>
	</div>
	<DocGraph
		docs={data.groups.flatMap((group) => group.docs)}
		edges={data.edges}
	/>
</div>
