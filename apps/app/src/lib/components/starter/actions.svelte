<!-- A team page's header actions: a saved team's Try it, and for both a saved team and a factory Delete (after a confirm) and History. -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import {
		starters_copy as copy,
		factory_starters_copy,
	} from '#lib/messaging.js';
	import PlayIcon from '@lucide/svelte/icons/play';
	import * as AlertDialog from '@werkerai/ui/alert-dialog';
	import { Button } from '@werkerai/ui/button';

	let {
		starter,
		kind = 'factory_starter',
		editable,
		deletable,
		history_open = $bindable(false),
		try_href,
		remove,
		remove_words,
	}: {
		/** The saved team or the factory. */
		starter: { id: string; name: string; description: string };
		/** What History reads. */
		kind?: 'factory_starter' | 'factory';
		editable: boolean;
		/** May delete it; a factory needs its own permission. */
		deletable?: boolean;
		history_open?: boolean;
		/** Where Try it goes; without it there is no Try it. */
		try_href?: string | undefined;
		remove: () => Promise<void>;
		/** The delete confirm's title and what it says. */
		remove_words?: { title: string; description: string };
	} = $props();

	const can_delete = $derived(deletable ?? editable);

	const words = $derived(
		remove_words ?? {
			title: factory_starters_copy.remove_title(starter.name),
			description: factory_starters_copy.remove_description,
		},
	);

	let removing = $state(false);
</script>

<div class="flex flex-wrap items-center gap-2">
	{#if try_href}
		<Hint text={copy.try_hint}>
			{#snippet child(props)}
				<Button {...props} size="sm" href={try_href}>
					<PlayIcon />{copy.try_it}
				</Button>
			{/snippet}
		</Hint>
	{/if}
	{#if can_delete}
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
		type={kind}
		id={starter.id}
		can_restore={editable}
		bind:open={history_open}
	/>
</div>

<AlertDialog.Root bind:open={removing}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{words.title}
			</AlertDialog.Title>
			<AlertDialog.Description>
				{words.description}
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
					{const { class: _default_look, ...action } =
						$derived(props)}
					<Button {...action} variant="destructive">
						{factory_starters_copy.remove}
					</Button>
				{/snippet}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
