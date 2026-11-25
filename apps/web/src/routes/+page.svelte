<script lang="ts">
	import Logo from '#lib/components/logo.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { landing_copy, product } from '#lib/messaging.js';
	import { resolve } from '$app/paths';
	import '@fontsource-variable/space-grotesk';

	const { example, run, state, offerings } = landing_copy;
	const title = `${product.name} | ${product.tagline}`;
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={product.description} />
	<link rel="canonical" href={landing_copy.url} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={landing_copy.url} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={product.description} />
</svelte:head>

<div class="mx-auto max-w-7xl px-5 sm:px-10">
	<header
		class="flex items-center justify-between border-b border-border py-5"
	>
		<Logo wordmark class="font-display" />
		<Button variant="ghost" href={resolve('/sign-in')}>
			{landing_copy.sign_in}
		</Button>
	</header>

	<main>
		<section
			class="grid items-center gap-x-10 gap-y-4 py-14 lg:grid-cols-[1fr_1.1fr] lg:py-24"
		>
			<h1
				class="font-display text-6xl leading-none font-semibold tracking-tighter text-balance sm:text-8xl"
			>
				{product.tagline}
			</h1>
			<p
				class="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground sm:text-xl lg:col-start-1"
			>
				{landing_copy.lead}
			</p>

			<!--
				The logo's W unfolded: nodes joined by handoffs, and only
				the last node, the result, takes the accent.
			-->
			<figure
				class="mt-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0"
				aria-labelledby="example-label"
			>
				<div
					class="rounded-2xl bg-brand-ground p-6 text-brand-ink sm:p-10"
				>
					<p id="example-label" class="sr-only">{example.label}</p>
					<p class="text-sm text-brand-ink/60">{example.you}</p>
					<p
						class="mt-2 max-w-2xl font-display text-2xl leading-snug tracking-tight sm:text-3xl"
					>
						{example.description}
					</p>

					<p class="mt-10 text-sm text-brand-ink/60">
						{example.werker}
					</p>
					<ol class="chain mt-5 grid xl:grid-cols-4">
						{#each example.steps as step, index (step.name)}
							<li class="flex gap-4 xl:flex-col" style:--i={index}>
								<div class="flex flex-col items-center xl:flex-row">
									<span
										class="node size-5 shrink-0 rounded-full bg-brand-ink"
									></span>
									<span
										class="link min-h-8 w-1 flex-1 bg-brand-ink xl:h-1 xl:min-h-0 xl:w-auto"
									></span>
								</div>
								<div class="label pb-6 xl:pr-6 xl:pb-0">
									<p class="font-medium">{step.name}</p>
									<p class="text-sm text-brand-ink/60">
										{step.agent}
									</p>
								</div>
							</li>
						{/each}
						<li
							class="flex gap-4 xl:flex-col"
							style:--i={example.steps.length}
						>
							<div class="flex items-center">
								<span
									class="node size-5 shrink-0 rounded-full bg-brand"
								></span>
							</div>
							<div class="label">
								<p class="font-medium">{example.result}</p>
								<p class="text-sm text-brand-ink/60">
									{example.result_note}
								</p>
							</div>
						</li>
					</ol>
				</div>
				<figcaption class="mt-3 text-sm text-muted-foreground">
					{example.note}
				</figcaption>
			</figure>
		</section>

		<section
			class="grid gap-8 border-t py-16 md:grid-cols-12"
			aria-labelledby="run-title"
		>
			<h2
				id="run-title"
				class="font-display text-3xl font-semibold tracking-tight md:col-span-4"
			>
				{run.title}
			</h2>
			<ol class="md:col-span-8">
				{#each run.steps as step, index (step.name)}
					<li
						class="grid grid-cols-[2.5rem_1fr] gap-x-4 border-b py-5 first:pt-0 last:border-b-0 last:pb-0"
					>
						<span
							class="font-display text-xl text-muted-foreground tabular-nums"
							aria-hidden="true"
						>
							{index + 1}
						</span>
						<div>
							<h3 class="text-lg font-medium">{step.name}</h3>
							<p class="mt-1 max-w-xl text-muted-foreground">
								{step.detail}
							</p>
						</div>
					</li>
				{/each}
			</ol>
		</section>

		<section
			class="grid gap-8 border-t py-16 md:grid-cols-12"
			aria-labelledby="state-title"
		>
			<div class="md:col-span-4">
				<h2
					id="state-title"
					class="font-display text-3xl font-semibold tracking-tight"
				>
					{state.title}
				</h2>
				<p class="mt-4 text-muted-foreground">{state.lead}</p>
			</div>
			<div class="grid gap-10 sm:grid-cols-2 md:col-span-8">
				<div>
					<h3 class="font-medium">{state.built_title}</h3>
					<ul class="mt-4 grid gap-3">
						{#each state.built as item (item)}
							<li class="flex gap-3">
								<span
									class="mt-2 size-2 shrink-0 rounded-full bg-foreground"
								></span>
								{item}
							</li>
						{/each}
					</ul>
				</div>
				<div>
					<h3 class="font-medium">{state.missing_title}</h3>
					<ul class="mt-4 grid gap-3 text-muted-foreground">
						{#each state.missing as item (item)}
							<li class="flex gap-3">
								<span
									class="mt-2 size-2 shrink-0 rounded-full border border-muted-foreground"
								></span>
								{item}
							</li>
						{/each}
					</ul>
				</div>
			</div>
		</section>

		<section
			class="grid gap-8 border-t py-16 md:grid-cols-12"
			aria-labelledby="offerings-title"
		>
			<div class="md:col-span-4">
				<h2
					id="offerings-title"
					class="font-display text-3xl font-semibold tracking-tight"
				>
					{offerings.title}
				</h2>
				<p class="mt-4 text-muted-foreground">{offerings.lead}</p>
			</div>
			<ul class="md:col-span-8">
				{#each offerings.list as offering (offering.name)}
					<li
						class="border-b py-5 first:pt-0 last:border-b-0 last:pb-0"
					>
						<div class="flex flex-wrap items-center gap-3">
							<h3 class="text-lg font-medium">{offering.name}</h3>
							<Badge variant="secondary">{offering.status}</Badge>
						</div>
						<p class="mt-1 max-w-xl text-muted-foreground">
							{offering.detail}
						</p>
					</li>
				{/each}
			</ul>
		</section>
	</main>

	<footer class="border-t py-8 text-sm text-muted-foreground">
		{landing_copy.footer}
	</footer>
</div>

<style>
	/*
	 * The one moment of motion: on load the work is handed along the
	 * chain, node by node, and arrives at the result.
	 */
	@media (prefers-reduced-motion: no-preference) {
		.chain .node,
		.chain .label {
			animation: arrive 0.4s ease-out both;
			animation-delay: calc(var(--i) * 0.5s + 0.3s);
		}

		.chain .link {
			animation: hand-off 0.3s ease-out both;
			animation-delay: calc(var(--i) * 0.5s + 0.5s);
		}
	}

	@keyframes arrive {
		from {
			opacity: 0;
			scale: 0.6;
		}
	}

	@keyframes hand-off {
		from {
			opacity: 0;
		}
	}
</style>
