<script lang="ts">
	import { product, waiting_list_copy } from '#lib/messaging.ts';
	import { confirm } from '#lib/waiting-list.remote.ts';
	import type { ConfirmResult } from '#lib/waiting-list.ts';
	import { resolve } from '$app/paths';
	import { Button } from '@werkerai/ui/button';
	import { onMount } from 'svelte';

	const copy = waiting_list_copy.page;

	// The token is in the fragment, which is never sent to a server.
	let token = $state<string | null>(null);
	let working = $state(false);
	let answer = $state<ConfirmResult | null>(null);

	onMount(() => {
		token = location.hash.slice(1);
	});

	const words = $derived.by(() => {
		if (answer === 'done') return copy.confirmed;

		if (answer === 'old_link') return copy.old_link;

		if (answer === 'failed') return waiting_list_copy.results.failed;

		return token === '' ? copy.no_link : copy.lead;
	});

	const can_act = $derived(
		!!token && (answer === null || answer === 'failed'),
	);

	async function act() {
		if (!token) return;
		working = true;
		answer = await confirm(token).catch(() => 'failed' as const);
		working = false;
	}
</script>

<svelte:head>
	<title>{copy.title} | {product.name}</title>
	<meta name="robots" content="noindex" />
	<meta name="referrer" content="no-referrer" />
</svelte:head>

<main class="mx-auto max-w-2xl px-5 py-24 sm:px-10">
	<h1 class="font-display text-4xl font-semibold tracking-tight">
		{copy.title}
	</h1>
	<p class="mt-4 text-lg text-muted-foreground" role="status">
		{words}
	</p>
	<div class="mt-8 flex flex-wrap gap-3">
		{#if can_act}
			<Button disabled={working} onclick={act}>
				{copy.confirm}
			</Button>
		{:else}
			<Button variant="outline" href={resolve('/')}>
				{copy.home}
			</Button>
		{/if}
	</div>
</main>
