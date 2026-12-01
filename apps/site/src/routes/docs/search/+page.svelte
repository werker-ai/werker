<script lang="ts">
	import Marked from '#lib/components/docs/marked.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { search_href } from '#lib/docs/links.ts';
	import { search_docs, section_href } from '#lib/docs/search.ts';
	import { doc_search_sections } from '#lib/docs/sections.svelte.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { browser } from '$app/env';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Input } from '@werkerai/ui/input';
	import { onMount } from 'svelte';

	const copy = docs_copy.search;
	const most_hits = 30;

	/** What is typed, until another search is opened by its address. */
	let typed = $state<string | null>(null);

	afterNavigate(() => (typed = null));

	// The page is built ahead, when there is no query to read.
	const asked = $derived(
		browser ? (page.url.searchParams.get('q') ?? '') : '',
	);

	const query = $derived(typed ?? asked);

	const hits = $derived(
		search_docs(doc_search_sections.all, query, most_hits),
	);

	const summary = $derived.by(() => {
		if (doc_search_sections.progress === 'failed') return copy.failed;

		if (!query.trim()) return copy.type;

		if (doc_search_sections.progress !== 'ready') return copy.loading;

		return copy.found(hits.length, hits.length === most_hits);
	});

	onMount(() => void doc_search_sections.load());

	/** Results follow what is typed; Enter puts it in the address. */
	function on_submit(event: SubmitEvent) {
		event.preventDefault();
		void goto(search_href(query), { reset: false });
	}
</script>

<Seo
	title={copy.title}
	description={copy.description}
	path="/docs/search"
/>

<div class="mx-auto grid max-w-3xl gap-6 px-5 py-8">
	<h1 class="font-display text-4xl font-semibold tracking-tight">
		{copy.title}
	</h1>
	<form onsubmit={on_submit}>
		<Input
			type="search"
			name="q"
			value={query}
			placeholder={copy.placeholder}
			aria-label={copy.open}
			oninput={(event) => (typed = event.currentTarget.value)}
		/>
	</form>
	<p class="text-sm text-muted-foreground" aria-live="polite">
		{summary}
	</p>
	<ol class="grid gap-6">
		{#each hits as { section, excerpt } (section.slug)}
			<li>
				<a
					href={section_href(section, query)}
					class="font-medium text-primary underline-offset-4 hover:underline"
				>
					<Marked text={section.title} {query} />
					{#if section.heading}
						› <Marked text={section.heading} {query} />
					{/if}
				</a>
				<p class="mt-1 text-sm">
					<Marked text={excerpt} {query} />
				</p>
				<p class="mt-1 text-xs text-muted-foreground">
					{section_href(section)}
				</p>
			</li>
		{/each}
	</ol>
</div>
