<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { factory_detail_copy } from '#lib/messaging.js';
	import { untrack } from 'svelte';

	type Settings = {
		/** Blank restores the built-in prompt. */
		conversation_prompt: string;
		/** Null restores the built-in limit. */
		turn_limit: number | null;
		listen: boolean;
	};

	let {
		value,
		builtin,
		editable,
		save,
	}: {
		/** The factory's own settings; null where it uses the built-in. */
		value: {
			conversation_prompt: string | null;
			turn_limit: number | null;
			listen: boolean;
		};
		builtin: { conversation_prompt: string; turn_limit: number };
		editable: boolean;
		save: (settings: Settings) => Promise<void>;
	} = $props();

	const id = $props.id();
	const initial = untrack(() => value);

	let prompt = $state(
		initial.conversation_prompt ??
			untrack(() => builtin).conversation_prompt,
	);

	// A number field yields a number, or nothing while it is blank.
	let limit = $state<number | null | undefined>(initial.turn_limit);
	let listen = $state(initial.listen);
	let pending = $state(false);
	let failure = $state('');
	let saved = $state(false);

	const turn_limit = $derived(limit ?? null);

	const valid = $derived(
		prompt.trim().length > 0 &&
			(turn_limit === null ||
				(Number.isInteger(turn_limit) && turn_limit > 0)),
	);

	const changed = $derived(
		prompt.trim() !==
			(
				value.conversation_prompt ?? builtin.conversation_prompt
			).trim() ||
			turn_limit !== value.turn_limit ||
			listen !== value.listen,
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();

		if (!valid) {
			failure = factory_detail_copy.turn_limit_invalid;

			return;
		}

		pending = true;
		failure = '';
		saved = false;

		try {
			await save({
				// The built-in text saved unchanged keeps the factory on the built-in.
				conversation_prompt:
					prompt.trim() === builtin.conversation_prompt.trim()
						? ''
						: prompt,
				turn_limit,
				listen,
			});
			saved = true;
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

<form
	onsubmit={submit}
	novalidate
	class="grid gap-5 border-t py-5 text-sm"
	aria-label={factory_detail_copy.room_settings}
>
	<h3 class="font-medium">{factory_detail_copy.room_settings}</h3>
	<Field.Field>
		<div class="flex flex-wrap items-center gap-2">
			<Field.Label for="{id}-prompt">
				{factory_detail_copy.conversation_prompt}
			</Field.Label>
			<Badge
				variant={value.conversation_prompt === null
					? 'secondary'
					: 'default'}
			>
				{value.conversation_prompt === null
					? factory_detail_copy.builtin
					: factory_detail_copy.edited}
			</Badge>
		</div>
		<Textarea
			id="{id}-prompt"
			class="max-h-80 min-h-40 text-sm"
			readonly={!editable || pending}
			bind:value={prompt}
		/>
		<Field.Description>
			{factory_detail_copy.conversation_prompt_hint}
		</Field.Description>
		{#if editable && value.conversation_prompt !== null}
			<Button
				type="button"
				variant="ghost"
				size="sm"
				class="justify-self-start text-muted-foreground"
				disabled={pending}
				onclick={() => (prompt = builtin.conversation_prompt)}
			>
				{factory_detail_copy.use_builtin_prompt}
			</Button>
		{/if}
	</Field.Field>
	<Field.Field>
		<Field.Label for="{id}-limit">
			{factory_detail_copy.turn_limit}
		</Field.Label>
		<Input
			id="{id}-limit"
			type="number"
			min="1"
			step="1"
			inputmode="numeric"
			class="w-32"
			placeholder={String(builtin.turn_limit)}
			readonly={!editable || pending}
			bind:value={limit}
		/>
		<Field.Description>
			{factory_detail_copy.turn_limit_hint(builtin.turn_limit)}
		</Field.Description>
	</Field.Field>
	<Field.Field orientation="horizontal">
		<Switch
			id="{id}-listen"
			disabled={!editable || pending}
			bind:checked={listen}
		/>
		<div class="grid gap-1">
			<Field.Label for="{id}-listen">
				{factory_detail_copy.listen}
			</Field.Label>
			<Field.Description>
				{factory_detail_copy.listen_hint}
			</Field.Description>
		</div>
	</Field.Field>
	{#if failure}
		<p role="alert" class="text-destructive">{failure}</p>
	{/if}
	{#if editable}
		<div class="flex flex-wrap items-center gap-2">
			<Button type="submit" size="sm" disabled={pending || !changed}>
				{factory_detail_copy.save_room_settings}
			</Button>
			{#if saved && !changed}
				<span role="status" class="text-muted-foreground">
					{factory_detail_copy.room_settings_saved}
				</span>
			{/if}
		</div>
	{/if}
</form>
