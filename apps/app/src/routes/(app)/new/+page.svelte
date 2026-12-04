<script lang="ts">
	import Composer from '#lib/components/composer/composer.svelte';
	import { no_picks } from '#lib/mentions/new-picks.js';
	import { new_copy, product } from '#lib/messaging.js';
	import { get_dictation_ready } from '#lib/remote/dictation.remote.js';
	import {
		get_attachment_limits,
		get_capabilities,
		get_mentionable,
		get_run_models,
		queue_run,
	} from '#lib/remote/runs.remote.js';
	import { page } from '$app/state';

	let { data } = $props();
	const preferences = $derived(data.membership?.run_preferences);

	// One await for all, so none waits for another.
	const [models, capabilities, dictation, mentionable, limits] =
		$derived(
			await Promise.all([
				get_run_models(),
				get_capabilities(),
				get_dictation_ready(),
				get_mentionable(),
				get_attachment_limits(),
			]),
		);

	// The palette opens /new?q=… with the text already typed.
	const typed = page.url.searchParams.get('q');

	if (typed) queue_run.fields.description.set(typed);

	// /new?starter=… opens with that saved team already picked.
	const starter_id = page.url.searchParams.get('starter');

	const starter = $derived(
		mentionable.starters.find((item) => item.id === starter_id),
	);

	const picked = $derived(
		starter ? { ...no_picks, starter } : no_picks,
	);
</script>

<svelte:head>
	<title>{new_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-1 flex-col items-center px-4 py-10 md:py-20">
	<div
		class="flex w-full max-w-3xl flex-1 flex-col justify-center gap-8"
	>
		<h1
			class="creation-heading self-center text-center text-3xl font-semibold tracking-tight"
		>
			{new_copy.heading}
		</h1>

		<div class="creation-request">
			<!-- Opened again with another starter, it starts from that one. -->
			{#key starter?.id}
				<Composer
					form={queue_run}
					{models}
					{capabilities}
					preferred_model={preferences?.new_run_model}
					dictation={dictation && !preferences?.hide_dictation}
					{mentionable}
					{picked}
					attachment_limits={limits}
					ideas={new_copy.idea_list}
				/>
			{/key}
		</div>
	</div>
	<p class="mt-10 text-xs text-muted-foreground">
		{new_copy.disclaimer}
	</p>
</div>
