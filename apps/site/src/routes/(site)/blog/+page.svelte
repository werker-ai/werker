<script lang="ts">
	import Seo from '#lib/components/seo.svelte';
	import { long_date, posts } from '#lib/content.ts';
	import { blog_copy } from '#lib/messaging.ts';
	import { resolve } from '$app/paths';
</script>

<Seo
	title={blog_copy.title}
	description={blog_copy.description}
	path="/blog"
/>

<svelte:head>
	<link
		rel="alternate"
		type="application/rss+xml"
		title={blog_copy.feed_title}
		href={resolve('/blog/rss.xml')}
	/>
</svelte:head>

<main class="mx-auto max-w-7xl px-5 sm:px-10">
	<header class="max-w-3xl py-12 lg:py-16">
		<h1
			class="font-display text-4xl leading-tight font-semibold tracking-tight sm:text-5xl"
		>
			{blog_copy.title}
		</h1>
		<p class="mt-5 text-lg leading-relaxed text-muted-foreground">
			{blog_copy.lead}
		</p>
	</header>
	{#if posts.length === 0}
		<p class="border-t py-10 text-muted-foreground">
			{blog_copy.empty}
		</p>
	{:else}
		<ul class="border-t">
			{#each posts as post (post.slug)}
				<li
					class="grid gap-x-8 gap-y-1 border-b py-8 md:grid-cols-12"
				>
					<time
						datetime={post.published}
						class="text-sm text-muted-foreground md:col-span-3 md:pt-1.5"
					>
						{long_date(post.published)}
					</time>
					<div class="md:col-span-9">
						<h2
							class="font-display text-2xl font-semibold tracking-tight"
						>
							<a
								href={resolve('/(site)/blog/[slug]', {
									slug: post.slug,
								})}
								class="underline-offset-4 hover:underline"
							>
								{post.title}
							</a>
						</h2>
						<p class="mt-2 max-w-2xl text-muted-foreground">
							{post.description}
						</p>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</main>
