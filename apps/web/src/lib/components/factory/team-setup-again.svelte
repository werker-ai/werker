<script lang="ts">
	import { factory_team_copy } from '#lib/messaging.js';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import { Button } from '@werkerai/ui/button';
	import { Textarea } from '@werkerai/ui/textarea';
	import { untrack } from 'svelte';

	let {
		brief,
		working = false,
		run,
	}: {
		/** What the team works on now: the factory's description. */
		brief: string;
		/** A setup is under way: another cannot be started. */
		working?: boolean;
		/** Saves the brief and queues the setup. */
		run: (brief: string) => Promise<void>;
	} = $props();

	const id = $props.id();
	let text = $state(untrack(() => brief));
	let pending = $state(false);
	let done = $state(false);
	let failure = $state('');

	async function start() {
		failure = '';
		done = false;

		if (!text.trim()) {
			failure = factory_team_copy.brief_required;

			return;
		}

		pending = true;

		try {
			await run(text.trim());
			done = true;
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

<section
	class="grid gap-3 border-t py-5 text-sm"
	aria-label={factory_team_copy.section}
	data-submit-scope
>
	<h3 class="font-medium">{factory_team_copy.section}</h3>
	<label class="sr-only" for={id}>{factory_team_copy.brief}</label>
	<Textarea
		{id}
		bind:value={text}
		rows={3}
		readonly={pending || working}
		placeholder={factory_team_copy.brief}
		class="max-h-60 min-h-20 resize-none"
	/>
	<p class="text-muted-foreground">{factory_team_copy.again_hint}</p>
	<div>
		<Button
			type="button"
			variant="outline"
			size="sm"
			disabled={pending || working}
			onclick={start}
			data-submit
		>
			{#if pending || working}
				<LoaderCircleIcon class="animate-spin" />
			{/if}
			{working
				? factory_team_copy.again_working
				: factory_team_copy.again}
		</Button>
	</div>
	{#if done && !failure}
		<p role="status" class="text-muted-foreground">
			{factory_team_copy.again_started}
		</p>
	{/if}
	{#if failure}
		<p role="alert" class="text-destructive">{failure}</p>
	{/if}
</section>
