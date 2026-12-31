<!-- A team's room settings in three lines, edited in a sheet: the conversation prompt, turns per message, and whether everyone reads every message. Used on a saved team's page and on a factory's Team page. -->
<script lang="ts">
	import {
		starters_copy as copy,
		factory_detail_copy as form_copy,
	} from '#lib/messaging.js';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import type { FactoryRoomSettings } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as Sheet from '@werkerai/ui/sheet';
	import { Switch } from '@werkerai/ui/switch';
	import { Textarea } from '@werkerai/ui/textarea';

	let {
		value,
		builtin,
		editable,
		save,
		description = copy.room_edit_description,
	}: {
		/** The team's own settings; null where it uses the built-in. */
		value: FactoryRoomSettings;
		builtin: { conversation_prompt: string; turn_limit: number };
		editable: boolean;
		/** Saves the settings; a null prompt or limit is the built-in. */
		save: (settings: FactoryRoomSettings) => Promise<void>;
		/** What the sheet says these settings are for. */
		description?: string;
	} = $props();

	const id = $props.id();
	let open = $state(false);
	let prompt = $state('');

	// A number field yields a number, or nothing while it is blank.
	let limit = $state<number | null | undefined>(null);
	let listen = $state(true);
	let pending = $state(false);
	let failure = $state('');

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

	function start() {
		prompt = value.conversation_prompt ?? builtin.conversation_prompt;
		limit = value.turn_limit;
		listen = value.listen;
		failure = '';
		open = true;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();

		if (!valid) {
			failure = form_copy.turn_limit_invalid;

			return;
		}

		pending = true;
		failure = '';

		try {
			await save({
				// The built-in text saved unchanged keeps the built-in.
				conversation_prompt:
					prompt.trim() === builtin.conversation_prompt.trim()
						? null
						: prompt,
				turn_limit,
				listen,
			});
			open = false;
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

<section class="grid gap-2" aria-label={copy.room}>
	<div class="flex items-center justify-between gap-2">
		<h2 class="text-sm font-medium">{copy.room}</h2>
		<Button
			type="button"
			variant="ghost"
			size="sm"
			class="text-muted-foreground"
			aria-label={`${editable ? copy.edit : copy.view}: ${copy.room}`}
			onclick={start}
		>
			<PencilIcon />{editable ? copy.edit : copy.view}
		</Button>
	</div>
	<ul
		class="grid gap-1 rounded-xl border bg-card p-4 text-sm text-muted-foreground"
	>
		<li>
			{value.conversation_prompt === null
				? copy.prompt_builtin
				: copy.prompt_edited}
		</li>
		<li>
			{value.turn_limit === null
				? copy.turns_builtin(builtin.turn_limit)
				: copy.turns(value.turn_limit)}
		</li>
		<li>{value.listen ? copy.listen_on : copy.listen_off}</li>
	</ul>
</section>

<Sheet.Root bind:open>
	<Sheet.Content class="w-full gap-0 sm:max-w-xl">
		<Sheet.Header class="border-b pe-12">
			<Sheet.Title>{copy.room_edit_title}</Sheet.Title>
			<Sheet.Description>{description}</Sheet.Description>
		</Sheet.Header>
		<form
			onsubmit={submit}
			novalidate
			class="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto p-4 text-sm"
			aria-label={copy.room}
		>
			<Field.Field>
				<div class="flex flex-wrap items-center gap-2">
					<Field.Label for="{id}-prompt">
						{form_copy.conversation_prompt}
					</Field.Label>
					<Badge
						variant={
							value.conversation_prompt === null
								? 'secondary'
								: 'default'
						}
					>
						{value.conversation_prompt === null
							? form_copy.builtin
							: form_copy.edited}
					</Badge>
				</div>
				<Textarea
					id="{id}-prompt"
					class="max-h-80 min-h-40 text-sm"
					readonly={!editable || pending}
					bind:value={prompt}
				/>
				<Field.Description>
					{form_copy.conversation_prompt_hint}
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
						{form_copy.use_builtin_prompt}
					</Button>
				{/if}
			</Field.Field>
			<Field.Field>
				<Field.Label for="{id}-limit">
					{form_copy.turn_limit}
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
					{form_copy.turn_limit_hint(builtin.turn_limit)}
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
						{form_copy.listen}
					</Field.Label>
					<Field.Description>
						{form_copy.listen_hint}
					</Field.Description>
				</div>
			</Field.Field>
			{#if failure}
				<p role="alert" class="text-destructive">{failure}</p>
			{/if}
			{#if editable}
				<div>
					<Button
						type="submit"
						size="sm"
						disabled={pending || !changed}
					>
						{form_copy.save_room_settings}
					</Button>
				</div>
			{/if}
		</form>
	</Sheet.Content>
</Sheet.Root>
