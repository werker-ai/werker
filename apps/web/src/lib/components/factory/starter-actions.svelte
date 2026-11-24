<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { factory_starters_copy } from '#lib/messaging.js';

	let {
		starter,
		save_as,
		update,
	}: {
		/** The starter this factory came from, or was first saved as. */
		starter: { id: string; name: string } | null;
		/** Saves the team as it is now as a new starter. */
		save_as: () => Promise<{ name: string }>;
		/** Writes the team as it is now back to `starter`. */
		update: () => Promise<{ name: string }>;
	} = $props();

	let pending = $state(false);
	let done = $state('');
	let failure = $state('');

	async function run(
		work: () => Promise<{ name: string }>,
		message: (name: string) => string,
	) {
		pending = true;
		done = '';
		failure = '';

		try {
			done = message((await work()).name);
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
	aria-label={factory_starters_copy.section}
>
	<h3 class="font-medium">{factory_starters_copy.section}</h3>
	<p class="text-muted-foreground">
		{starter
			? factory_starters_copy.linked_hint(starter.name)
			: factory_starters_copy.save_hint}
	</p>
	<div class="flex flex-wrap items-center gap-2">
		{#if starter}
			<Button
				type="button"
				size="sm"
				disabled={pending}
				onclick={() => run(update, factory_starters_copy.updated)}
			>
				{factory_starters_copy.update}
			</Button>
		{/if}
		<Button
			type="button"
			variant="outline"
			size="sm"
			disabled={pending}
			onclick={() => run(save_as, factory_starters_copy.saved)}
		>
			{starter
				? factory_starters_copy.save_as_new
				: factory_starters_copy.save_as}
		</Button>
		<a
			href="/factories/presets"
			class="text-muted-foreground underline underline-offset-4 hover:text-foreground"
		>
			{factory_starters_copy.manage}
		</a>
	</div>
	{#if done}
		<p role="status" class="text-muted-foreground">{done}</p>
	{/if}
	{#if failure}
		<p role="alert" class="text-destructive">{failure}</p>
	{/if}
</section>
