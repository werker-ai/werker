<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { factory_detail_copy } from '#lib/messaging.js';
	import { untrack } from 'svelte';

	let {
		value,
		builtin,
		editable,
		save,
	}: {
		/** The factory's own prompt; null while it uses the built-in. */
		value: string | null;
		builtin: string;
		editable: boolean;
		/** Blank restores the built-in. */
		save: (conversation_prompt: string) => Promise<void>;
	} = $props();

	const id = $props.id();
	let text = $state(untrack(() => value ?? builtin));
	let pending = $state(false);
	let failure = $state('');
	let saved = $state(false);

	const changed = $derived(text.trim() !== (value ?? builtin).trim());

	async function submit(next: string) {
		pending = true;
		failure = '';
		saved = false;

		try {
			// Saving the built-in text unchanged keeps the factory on the built-in.
			await save(next.trim() === builtin.trim() ? '' : next);
			saved = true;
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

<section class="grid gap-2 border-t py-5 text-sm">
	<div class="flex flex-wrap items-center gap-2">
		<label class="font-medium" for={id}>
			{factory_detail_copy.conversation_prompt}
		</label>
		<Badge variant={value === null ? 'secondary' : 'default'}>
			{value === null
				? factory_detail_copy.conversation_prompt_builtin
				: factory_detail_copy.conversation_prompt_edited}
		</Badge>
	</div>
	<p class="text-muted-foreground">
		{factory_detail_copy.conversation_prompt_hint}
	</p>
	<Textarea
		{id}
		class="max-h-80 min-h-40 text-sm"
		readonly={!editable || pending}
		bind:value={text}
	/>
	{#if failure}
		<p role="alert" class="text-destructive">{failure}</p>
	{/if}
	{#if editable}
		<div class="flex flex-wrap items-center gap-2">
			<Button
				type="button"
				size="sm"
				disabled={pending || !changed || !text.trim()}
				onclick={() => submit(text)}
			>
				{factory_detail_copy.save_conversation_prompt}
			</Button>
			{#if value !== null}
				<Button
					type="button"
					variant="ghost"
					size="sm"
					class="text-muted-foreground"
					disabled={pending}
					onclick={() => submit('')}
				>
					{factory_detail_copy.reset_conversation_prompt}
				</Button>
			{/if}
			{#if saved && !changed}
				<span role="status" class="text-muted-foreground">
					{factory_detail_copy.conversation_prompt_saved}
				</span>
			{/if}
		</div>
	{/if}
</section>
