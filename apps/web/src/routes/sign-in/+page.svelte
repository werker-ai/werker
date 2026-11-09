<script lang="ts">
	import { product, sign_in_copy } from '#lib/messaging.js';

	let { form } = $props();
</script>

<svelte:head>
	<title>{sign_in_copy.title} | {product.name}</title>
</svelte:head>

<main class="mx-auto max-w-sm px-6 py-16">
	<h1 class="text-3xl font-semibold tracking-tight">
		{sign_in_copy.title}
	</h1>
	<form method="POST" class="mt-8 flex flex-col gap-4">
		<label class="flex flex-col gap-1 text-sm font-medium">
			{sign_in_copy.email}
			<input
				class="rounded-lg border border-[#d6e0d8] bg-white px-3 py-2"
				type="email"
				name="email"
				autocomplete="email"
				required
				value={form?.email ?? ''}
			/>
		</label>
		<label class="flex flex-col gap-1 text-sm font-medium">
			{sign_in_copy.password}
			<input
				class="rounded-lg border border-[#d6e0d8] bg-white px-3 py-2"
				type="password"
				name="password"
				autocomplete="current-password"
				required
			/>
		</label>
		{#if form?.failed}
			<p class="text-sm text-[#a33a2b]" role="alert">
				{sign_in_copy.failed}
			</p>
		{/if}
		<button
			class="rounded-lg bg-[#266b50] px-4 py-2 font-medium text-white"
		>
			{sign_in_copy.submit}
		</button>
	</form>
</main>
