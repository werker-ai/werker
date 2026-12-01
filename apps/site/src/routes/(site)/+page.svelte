<script lang="ts">
	import ConfirmDialog from '#lib/components/confirm-dialog.svelte';
	import LiveReel from '#lib/components/live-reel.svelte';
	import { doc_path } from '#lib/docs/links.ts';
	import Seo from '#lib/components/seo.svelte';
	import WaitingListForm from '#lib/components/waiting-list-form.svelte';
	import {
		landing_copy,
		product,
		reel_copy,
		waiting_list_copy,
	} from '#lib/messaging.ts';
	import {
		software_data,
		website_data,
	} from '#lib/structured-data.ts';
	import { resolve } from '$app/paths';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';

	const { hero, shown, state, offerings, start } = landing_copy;
	const last = shown.length - 1;
</script>

<Seo
	description={product.description}
	path="/"
	data={[website_data, software_data]}
/>

{#snippet read_more(link: { label: string; slug: string })}
	<a
		href={resolve('/(site)/[slug]', { slug: link.slug })}
		class="mt-4 inline-block font-medium text-primary underline underline-offset-4 hover:decoration-2"
	>
		{link.label}
	</a>
{/snippet}

<ConfirmDialog />

<main class="mx-auto max-w-7xl px-5 sm:px-10">
	<!-- The headline and the top of the video share the first screen. -->
	<section class="pt-8 pb-24 lg:pt-12 lg:pb-40">
		<div
			class="grid items-end gap-x-12 gap-y-5 lg:grid-cols-[1.35fr_1fr]"
		>
			<h1
				class="font-display text-5xl leading-none font-semibold tracking-tighter text-balance sm:text-6xl xl:text-7xl"
			>
				{landing_copy.title}
			</h1>
			<div>
				<p class="text-lg text-muted-foreground">
					{landing_copy.lead}
				</p>
				<div class="mt-4 flex flex-wrap gap-3">
					<Button size="lg" href="#waiting-list">
						{waiting_list_copy.join}
					</Button>
					<Button
						size="lg"
						variant="outline"
						href={doc_path(start.doc)}
					>
						{start.label}
					</Button>
				</div>
			</div>
		</div>
		<div class="wide mt-8">
			<LiveReel name={hero.reel} label={hero.label} />
		</div>
		<p class="mt-3 text-sm text-muted-foreground">{reel_copy.note}</p>
	</section>

	<!--
		The logo's rule, down the page: nodes joined by handoffs, and only
		the last, the result, takes the accent.
	-->
	<section aria-labelledby="shown-title">
		<h2 id="shown-title" class="sr-only">
			{landing_copy.shown_title}
		</h2>
		<ol>
			{#each shown as item, index (item.reel)}
				<li class="relative pb-28 lg:pb-48">
					<!-- The line runs behind the video to the next node. -->
					{#if index < last}
						<span
							class="absolute top-4 -bottom-4 left-2 w-1 bg-foreground"
						></span>
					{/if}
					<span
						class={[
							'absolute top-2 left-0 size-5 rounded-full lg:top-3',
							index === last
								? 'bg-brand ring-4 ring-brand-ground'
								: 'bg-foreground',
						]}
					></span>
					<div
						class="grid gap-x-12 gap-y-3 pl-10 lg:grid-cols-[1.35fr_1fr]"
					>
						<h3
							class="font-display text-3xl leading-tight font-semibold tracking-tight text-balance lg:text-5xl"
						>
							{item.title}
						</h3>
						<div class="lg:pt-2">
							<p class="max-w-prose text-lg text-muted-foreground">
								{item.detail}
							</p>
							{#if item.more}{@render read_more(item.more)}{/if}
						</div>
					</div>
					<div class="wide mt-8 lg:mt-10">
						<LiveReel name={item.reel} label={item.label} />
					</div>
				</li>
			{/each}
		</ol>
	</section>

	<div class="grid gap-x-10 gap-y-12 border-t py-16 lg:grid-cols-12">
		<section class="lg:col-span-4" aria-labelledby="state-title">
			<h2
				id="state-title"
				class="font-display text-3xl font-semibold tracking-tight"
			>
				{state.title}
			</h2>
			<p class="mt-3 max-w-prose text-muted-foreground">
				{state.lead}
			</p>
			{@render read_more(state.more)}
		</section>
		<section class="lg:col-span-8" aria-labelledby="offerings-title">
			<h2
				id="offerings-title"
				class="font-display text-3xl font-semibold tracking-tight"
			>
				{offerings.title}
			</h2>
			<p class="mt-3 max-w-prose text-muted-foreground">
				{offerings.lead}
			</p>
			<ul class="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-3">
				{#each offerings.list as offering (offering.name)}
					<li>
						<h3 class="text-lg font-medium">{offering.name}</h3>
						<Badge variant="secondary" class="mt-2">
							{offering.status}
						</Badge>
						<p class="mt-3 text-muted-foreground">
							{offering.detail}
						</p>
					</li>
				{/each}
			</ul>
			{@render read_more(offerings.more)}
		</section>
	</div>

	<section
		id="waiting-list"
		class="grid scroll-mt-6 gap-x-10 gap-y-6 border-t py-16 lg:grid-cols-12"
		aria-labelledby="waiting-title"
	>
		<div class="lg:col-span-5">
			<h2
				id="waiting-title"
				class="font-display text-3xl font-semibold tracking-tight"
			>
				{waiting_list_copy.title}
			</h2>
			<p class="mt-3 max-w-prose text-muted-foreground">
				{waiting_list_copy.lead}
			</p>
		</div>
		<div class="lg:col-span-7">
			<WaitingListForm />
		</div>
	</section>
</main>

<style>
	/*
	 * Wider than the text, centred on the page: as wide as fits, but not
	 * so tall that the title above it leaves the screen.
	 */
	.wide {
		position: relative;
		left: 50%;
		width: max(
			100%,
			min(96rem, 100vw - 5rem, (100svh - 12rem) * 16 / 9)
		);
		translate: -50%;
	}
</style>
