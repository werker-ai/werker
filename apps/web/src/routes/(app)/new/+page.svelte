<script lang="ts">
	import Composer from '#lib/components/composer.svelte';
	import { new_copy, product } from '#lib/messaging.js';
	import {
		get_capabilities,
		get_run_models,
		queue_run,
	} from '#lib/runs.remote.js';
	import { page } from '$app/state';
	import SparklesIcon from '@lucide/svelte/icons/sparkles';

	// One await for both, so neither waits for the other.
	const [models, capabilities] = $derived(
		await Promise.all([get_run_models(), get_capabilities()]),
	);

	let composer = $state<Composer>();

	// The palette opens /new?q=… with the text already typed.
	const typed = page.url.searchParams.get('q');

	if (typed) queue_run.fields.description.set(typed);
</script>

<svelte:head>
	<title>{new_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-1 flex-col items-center px-4 py-10 md:py-20">
	<div
		class="flex w-full max-w-2xl flex-1 flex-col justify-center gap-8"
	>
		<h1 class="text-center text-3xl font-semibold tracking-tight">
			{new_copy.heading}
		</h1>

		<Composer
			bind:this={composer}
			form={queue_run}
			{models}
			{capabilities}
		/>

		<section class="grid gap-3">
			<p class="text-center text-sm text-muted-foreground">
				{new_copy.ideas}
			</p>
			<div class="grid gap-3 sm:grid-cols-3">
				{#each new_copy.idea_list as idea (idea)}
					<button
						type="button"
						class="flex flex-col gap-3 rounded-xl border bg-card p-4 text-start text-sm transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
						onclick={() => composer?.fill(idea)}
					>
						<SparklesIcon class="size-4 text-muted-foreground" />
						{idea}
					</button>
				{/each}
			</div>
		</section>
	</div>
	<p class="mt-10 text-xs text-muted-foreground">
		{new_copy.disclaimer}
	</p>
</div>
