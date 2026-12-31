<script lang="ts">
	import Changes from '#lib/components/starter/changes.svelte';
	import {
		factory_starters_copy,
		starters_copy,
	} from '#lib/messaging.js';
	import type { StarterCopyPreview } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Dialog from '@werkerai/ui/dialog';

	let {
		starter,
		save_as,
		preview,
		update,
	}: {
		/** The starter this factory came from, or was first saved as. */
		starter: { id: string; name: string } | null;
		/** Saves the team as it is now as a new starter. */
		save_as: () => Promise<{ name: string }>;
		/** What updating `starter` would change; null when there is none. */
		preview: () => PromiseLike<StarterCopyPreview | null>;
		/** Writes the team as it is now back to `starter`. */
		update: () => Promise<{ name: string }>;
	} = $props();

	let pending = $state(false);
	let done = $state('');
	let failure = $state('');

	/** The diff shown before updating, while the dialog is open. */
	let reviewing = $state(false);
	let comparing = $state(false);
	let compared = $state<StarterCopyPreview | null>(null);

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

	async function review() {
		reviewing = true;
		comparing = true;
		compared = null;
		failure = '';

		try {
			compared = await preview();
		} catch (error) {
			reviewing = false;
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			comparing = false;
		}
	}

	async function confirm() {
		reviewing = false;
		await run(update, factory_starters_copy.updated);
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
				disabled={pending || comparing}
				onclick={review}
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
			href={
				starter
					? `/factories/teams/${encodeURIComponent(starter.id)}`
					: '/factories/teams'
			}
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

<Dialog.Root bind:open={reviewing}>
	<Dialog.Content
		class="grid max-h-[85vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-2xl"
	>
		<Dialog.Header>
			<Dialog.Title>
				{starters_copy.update_title(starter?.name ?? '')}
			</Dialog.Title>
			{#if compared && compared.changes.length > 0}
				<Dialog.Description>
					{starters_copy.update_description(
						compared.starter_name,
						compared.factory_name,
					)}
				</Dialog.Description>
			{/if}
		</Dialog.Header>
		<div class="min-h-0 overflow-y-auto">
			{#if comparing}
				<p role="status" class="text-sm text-muted-foreground">
					{starters_copy.update_loading}
				</p>
			{:else if compared && compared.changes.length > 0}
				<Changes changes={compared.changes} />
			{:else}
				<p role="status" class="text-sm text-muted-foreground">
					{starters_copy.update_nothing(
						compared?.starter_name ?? starter?.name ?? '',
					)}
				</p>
			{/if}
		</div>
		<Dialog.Footer>
			<Button
				type="button"
				variant="outline"
				onclick={() => (reviewing = false)}
			>
				{compared && compared.changes.length > 0
					? starters_copy.cancel
					: starters_copy.close}
			</Button>
			{#if compared && compared.changes.length > 0}
				<Button type="button" disabled={pending} onclick={confirm}>
					{starters_copy.update_confirm}
				</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
