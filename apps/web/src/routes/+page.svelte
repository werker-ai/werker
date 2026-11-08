<script lang="ts">
	import { product } from '#lib/messaging.js';
</script>

<svelte:head>
	<title>{product.name} | {product.tagline}</title>
	<meta name="description" content={product.description} />
</svelte:head>

<main
	class="mx-auto flex min-h-svh max-w-3xl flex-col justify-center gap-12 px-6 py-16"
>
	<header>
		<p class="mb-8 text-xl font-semibold tracking-tight">
			{product.name}
		</p>
		<h1 class="text-5xl font-semibold tracking-tight sm:text-7xl">
			{product.tagline}
		</h1>
		<p class="mt-6 max-w-xl text-lg leading-relaxed text-[#486257]">
			{product.description}
		</p>
	</header>

	<section
		aria-labelledby="project-status"
		class="rounded-2xl border border-[#d6e0d8] bg-white p-6"
	>
		<h2 id="project-status" class="font-semibold">A fresh start</h2>
		<p class="mt-2 text-sm leading-relaxed text-[#486257]">
			{product.status}
		</p>
	</section>

	<footer class="text-sm text-[#486257]">
		Werker is Dutch for worker.
	</footer>
</main>
