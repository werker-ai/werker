<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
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
		<p
			class="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground"
		>
			{product.description}
		</p>
	</header>

	<section aria-labelledby="project-status">
		<Card.Root>
			<Card.Header>
				<Card.Title id="project-status">
					<h2>A fresh start</h2>
				</Card.Title>
				<Card.Description>{product.status}</Card.Description>
			</Card.Header>
		</Card.Root>
	</section>

	<footer class="text-sm text-muted-foreground">
		Werker is Dutch for worker.
	</footer>
</main>
