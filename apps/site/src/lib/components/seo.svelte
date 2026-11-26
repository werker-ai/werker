<script lang="ts">
	import { product } from '#lib/messaging.ts';
	import { absolute_url } from '#lib/site.ts';
	import {
		json_ld_script,
		type JsonLd,
	} from '#lib/structured-data.ts';

	type Props = {
		/** The page's own title; the product name is added after it. */
		title?: string;
		description: string;
		/** The page's path, such as `/pricing`. */
		path: string;
		kind?: 'website' | 'article';
		/** The same page as markdown, such as `/pricing.md`. */
		markdown?: string;
		data?: readonly JsonLd[];
	};

	let {
		title,
		description,
		path,
		kind = 'website',
		markdown,
		data = [],
	}: Props = $props();

	const full_title = $derived(
		title
			? `${title} | ${product.name}`
			: `${product.name} | ${product.tagline}`,
	);

	const url = $derived(absolute_url(path));
</script>

<svelte:head>
	<title>{full_title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={url} />
	{#if markdown}
		<link
			rel="alternate"
			type="text/markdown"
			href={absolute_url(markdown)}
		/>
	{/if}
	<meta property="og:type" content={kind} />
	<meta property="og:site_name" content={product.name} />
	<meta property="og:url" content={url} />
	<meta property="og:title" content={full_title} />
	<meta property="og:description" content={description} />
	<meta name="twitter:card" content="summary" />
	{#each data as node (node['@type'])}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- JSON built here, with `<` escaped -->
		{@html json_ld_script(node)}
	{/each}
</svelte:head>
