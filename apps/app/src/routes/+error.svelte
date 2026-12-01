<script lang="ts">
	import ErrorState from '#lib/components/error-state.svelte';
	import { error_copy, product } from '#lib/messaging.js';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status} | {product.name}</title>
</svelte:head>

<main class="flex min-h-svh items-center justify-center p-6">
	<ErrorState
		status={page.status}
		href="/"
		link_label={error_copy.home}
	/>
</main>
