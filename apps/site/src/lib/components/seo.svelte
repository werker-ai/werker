<script lang="ts">
	import { product } from '#lib/messaging.ts';
	import {
		card_for_path,
		card_height,
		card_path,
		card_width,
		type Card,
	} from '#lib/og/cards.ts';
	import { absolute_url, site } from '#lib/site.ts';
	import {
		Head,
		SchemaOrg,
		type SchemaOrgProps,
		type SeoConfig,
	} from 'svead';

	type Props = {
		/** The page's own title; the product name is added after it. */
		title?: string;
		description: string;
		/** The page's path, such as `/pricing`. */
		path: string;
		/** The same page as markdown, such as `/pricing.md`. */
		markdown?: string;
		/** The share card, when it is not found by the page's path. */
		card?: Card;
		/** What the page is, in schema.org terms. */
		data?: SchemaOrgProps['schema'];
	};

	let {
		title,
		description,
		path,
		markdown,
		card: own_card,
		data,
	}: Props = $props();

	// The share card drawn for this page (src/lib/og/cards.ts).
	const card = $derived(own_card ?? card_for_path(path));

	const seo_config: SeoConfig = $derived({
		title: title
			? `${title} | ${product.name}`
			: `${product.name} | ${product.tagline}`,
		description,
		url: absolute_url(path),
		website: new URL(site.url).hostname,
		site_name: product.name,
		language: site.language.replace('-', '_'),
		open_graph_image: absolute_url(card_path(card)),
		open_graph_image_alt: `${card.title} ${card.description}`,
		open_graph_image_type: 'image/png',
		open_graph_image_width: card_width,
		open_graph_image_height: card_height,
		twitter_card_type: 'summary_large_image',
	});
</script>

<Head {seo_config} />

{#if data}
	<SchemaOrg schema={data} />
{/if}

<svelte:head>
	{#if markdown}
		<link
			rel="alternate"
			type="text/markdown"
			href={absolute_url(markdown)}
		/>
	{/if}
</svelte:head>
