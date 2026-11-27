<!-- A starter page's header actions: Try it on New, Rename, Delete and History. -->
<script lang="ts">
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import {
		starters_copy as copy,
		factory_starters_copy,
	} from '#lib/messaging.js';
	import PlayIcon from '@lucide/svelte/icons/play';
	import * as AlertDialog from '@werkerai/ui/alert-dialog';
	import { Button } from '@werkerai/ui/button';
	import * as Dialog from '@werkerai/ui/dialog';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import { Textarea } from '@werkerai/ui/textarea';

	let {
		starter,
		editable,
		history_open = $bindable(false),
		rename,
		remove,
	}: {
		starter: { id: string; name: string; description: string };
		editable: boolean;
		history_open?: boolean;
		rename: (input: {
			name: string;
			description: string;
		}) => Promise<void>;
		remove: () => Promise<void>;
	} = $props();

	const id = $props.id();
	let renaming = $state(false);
	let removing = $state(false);
	let name = $state('');
	let description = $state('');
	let pending = $state(false);
	let failure = $state('');

	function start_rename() {
		name = starter.name;
		description = starter.description;
		failure = '';
		renaming = true;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();

		if (!name.trim()) return;

		pending = true;
		failure = '';

		try {
			await rename({
				name: name.trim(),
				description: description.trim(),
			});
			renaming = false;
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

<div class="flex flex-wrap items-center gap-2">
	<Button
		size="sm"
		href={`/new?starter=${encodeURIComponent(starter.id)}`}
		title={copy.try_hint}
	>
		<PlayIcon />{copy.try_it}
	</Button>
	{#if editable}
		<Button
			type="button"
			variant="outline"
			size="sm"
			onclick={start_rename}
		>
			{factory_starters_copy.rename}
		</Button>
		<Button
			type="button"
			variant="outline"
			size="sm"
			class="text-muted-foreground"
			onclick={() => (removing = true)}
		>
			{factory_starters_copy.remove}
		</Button>
	{/if}
	<HistorySheet
		type="factory_starter"
		id={starter.id}
		can_restore={editable}
		bind:open={history_open}
	/>
</div>

<Dialog.Root bind:open={renaming}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>
				{factory_starters_copy.rename_title}
			</Dialog.Title>
			<Dialog.Description>
				{factory_starters_copy.rename_description}
			</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={submit} novalidate class="grid min-w-0 gap-4">
			<Field.Field>
				<Field.Label for="{id}-name">
					{factory_starters_copy.name}
				</Field.Label>
				<Input id="{id}-name" autocomplete="off" bind:value={name} />
			</Field.Field>
			<Field.Field>
				<Field.Label for="{id}-about">
					{factory_starters_copy.about}
				</Field.Label>
				<Textarea
					id="{id}-about"
					class="field-sizing-fixed h-28 max-h-48 resize-y overflow-y-auto text-sm"
					bind:value={description}
				/>
			</Field.Field>
			{#if failure}
				<p role="alert" class="text-sm text-destructive">{failure}</p>
			{/if}
			<Dialog.Footer>
				<Button
					type="button"
					variant="outline"
					onclick={() => (renaming = false)}
				>
					{factory_starters_copy.cancel}
				</Button>
				<Button type="submit" disabled={pending || !name.trim()}>
					{factory_starters_copy.save}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<AlertDialog.Root bind:open={removing}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{factory_starters_copy.remove_title(starter.name)}
			</AlertDialog.Title>
			<AlertDialog.Description>
				{factory_starters_copy.remove_description}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>
				{factory_starters_copy.cancel}
			</AlertDialog.Cancel>
			<AlertDialog.Action
				onclick={() => {
					removing = false;
					void remove();
				}}
			>
				{#snippet child({ props })}
					<!-- Without the action's default-button classes. -->
					{@const { class: _default_look, ...action } = props}
					<Button {...action} variant="destructive">
						{factory_starters_copy.remove}
					</Button>
				{/snippet}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
