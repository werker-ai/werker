<script lang="ts">
	import Document from '#lib/components/document.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { long_date } from '#lib/content.ts';
	import { blog_copy } from '#lib/messaging.ts';
	import { post_data } from '#lib/structured-data.ts';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const meta = $derived(data.meta);
	const markdown = $derived(`/blog/${meta.slug}.md`);
</script>

<Seo
	title={meta.title}
	description={meta.description}
	path={`/blog/${meta.slug}`}
	kind="article"
	{markdown}
	data={[post_data(meta)]}
/>

<Document
	title={meta.title}
	lead={meta.description}
	dated={`${blog_copy.published} ${long_date(meta.published)}`}
	date={meta.published}
	{markdown}
>
	{#snippet before()}
		<a
			href={resolve('/blog')}
			class="mb-6 inline-block text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
		>
			{blog_copy.back}
		</a>
	{/snippet}

	<data.document />
</Document>
