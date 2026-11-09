<script lang="ts">
	import ErrorState from '#lib/components/error-state.svelte';
	import { error_copy, product } from '#lib/messaging.js';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status} | {product.name}</title>
</svelte:head>

<!-- Rendered inside the app layout, so the sidebar stays. -->
<div class="flex flex-1 items-center justify-center p-6">
	<ErrorState
		status={page.status}
		href="/dashboard"
		link_label={error_copy.dashboard}
	/>
</div>
