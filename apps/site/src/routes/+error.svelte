<script lang="ts">
	import SiteFrame from '#lib/components/site-frame.svelte';
	import { chrome_copy } from '#lib/messaging.ts';
	import { resolve } from '$app/paths';
	import { Button } from '@werkerai/ui/button';

	const { not_found } = chrome_copy;
</script>

<svelte:head>
	<title>{not_found.title}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<SiteFrame>
	<main class="mx-auto max-w-3xl px-5 py-24 sm:px-10">
		<h1 class="font-display text-4xl font-semibold tracking-tight">
			{not_found.title}
		</h1>
		<p class="mt-4 text-muted-foreground">{not_found.lead}</p>
		<Button href={resolve('/(site)')} class="mt-8">
			{not_found.back}
		</Button>
	</main>
</SiteFrame>
