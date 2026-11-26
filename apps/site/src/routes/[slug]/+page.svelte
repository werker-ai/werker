<script lang="ts">
	import Document from '#lib/components/document.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { long_date } from '#lib/content.ts';
	import { chrome_copy } from '#lib/messaging.ts';
	import { faq_data, page_data } from '#lib/structured-data.ts';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const meta = $derived(data.meta);
	const markdown = $derived(`/${meta.slug}.md`);

	const structured = $derived(
		data.faq.length > 0
			? [page_data(meta), faq_data(data.faq)]
			: [page_data(meta)],
	);
</script>

<Seo
	title={meta.title}
	description={meta.description}
	path={`/${meta.slug}`}
	kind="article"
	{markdown}
	data={structured}
/>

<Document
	title={meta.title}
	lead={meta.description}
	dated={`${chrome_copy.page.updated} ${long_date(meta.updated)}`}
	date={meta.updated}
	{markdown}
>
	<data.document />

	{#snippet after()}
		{#if data.next}
			<p class="text-sm text-muted-foreground">
				{chrome_copy.page.next_title}
			</p>
			<a
				href={resolve('/[slug]', { slug: data.next.slug })}
				class="mt-1 inline-block font-display text-2xl font-semibold tracking-tight underline-offset-4 hover:underline"
			>
				{data.next.title}
			</a>
			<p class="mt-2 text-muted-foreground">
				{data.next.description}
			</p>
		{/if}
	{/snippet}
</Document>
