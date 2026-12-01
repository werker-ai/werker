<script lang="ts">
	import DocOutline from '#lib/components/docs/outline.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { highlight_search } from '#lib/docs/highlight.ts';
	import {
		doc_file,
		doc_path,
		find_parameter,
	} from '#lib/docs/links.ts';
	import { chrome_copy, docs_copy } from '#lib/messaging.ts';
	import { doc_card } from '#lib/og/cards.ts';
	import { page_data } from '#lib/structured-data.ts';
	import { page } from '$app/state';
	import * as CodeBlock from '@werkerai/ui/code-block';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const path = $derived(doc_path(data.doc.slug));
	const file = $derived(doc_file(data.doc.slug));
	const markdown = $derived(`/docs/${data.doc.slug}.md`);

	/** Shows what a search found here, until the next page. */
	function show_found(article: Element) {
		const { hash } = page.url;

		return highlight_search(
			article,
			page.url.searchParams.get(find_parameter) ?? '',
			decodeURIComponent(hash.slice(1)),
		);
	}
</script>

<Seo
	title={data.doc.title}
	description={data.doc.description}
	{path}
	{markdown}
	card={doc_card(data.doc)}
	data={page_data(data.doc, path)}
/>

<div
	class="grid gap-10 px-5 py-8 lg:px-10 xl:grid-cols-[minmax(0,1fr)_15rem]"
>
	<div class="mx-auto w-full max-w-3xl min-w-0">
		<!-- A new doc is a new article, so its marks are its own. -->
		{#key data.doc.slug}
			<article class="prose prose-doc" {@attach show_found}>
				<data.document />
			</article>
		{/key}
		<div
			class="mt-12 flex flex-wrap items-center gap-x-5 gap-y-1 border-t pt-5 text-sm text-muted-foreground"
		>
			<!-- A file, not a page: the browser loads it itself. -->
			<a
				href={markdown}
				data-sveltekit-reload
				class="underline underline-offset-4 hover:text-foreground"
			>
				{chrome_copy.page.markdown}
			</a>
			<span class="flex min-w-0 items-center gap-1">
				<code class="truncate text-xs">{file}</code>
				<CodeBlock.CopyButton
					value={file}
					aria-label={docs_copy.copy_path}
				/>
			</span>
		</div>
	</div>
	<aside class="text-sm">
		<div
			class="grid scrollbar-thin gap-8 xl:sticky xl:top-22 xl:max-h-[calc(100dvh-7rem)] xl:overflow-y-auto"
		>
			{#if data.headings.length > 1}
				<!-- A new doc starts with nothing marked as read. -->
				{#key data.doc.slug}
					<DocOutline headings={data.headings} />
				{/key}
			{/if}
			{#if data.linked_from.length > 0}
				<nav aria-labelledby="linked-from">
					<h2 id="linked-from" class="font-medium">
						{docs_copy.linked_from}
					</h2>
					<ul class="mt-3 grid gap-2">
						{#each data.linked_from as doc (doc.slug)}
							<li>
								<a
									href={doc_path(doc.slug)}
									class="text-muted-foreground hover:text-foreground"
								>
									{doc.title}
								</a>
							</li>
						{/each}
					</ul>
				</nav>
			{/if}
		</div>
	</aside>
</div>
