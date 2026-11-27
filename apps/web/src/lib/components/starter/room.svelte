<!-- A starter's room settings in three lines, edited in a sheet with the factory's room settings form. -->
<script lang="ts">
	import RoomSettings from '#lib/components/factory/room-settings.svelte';
	import { starters_copy as copy } from '#lib/messaging.js';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import type { FactoryRoomSettings } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Sheet from '@werkerai/ui/sheet';

	let {
		value,
		builtin,
		editable,
		save,
	}: {
		value: FactoryRoomSettings;
		builtin: { conversation_prompt: string; turn_limit: number };
		editable: boolean;
		save: (settings: FactoryRoomSettings) => Promise<void>;
	} = $props();

	let open = $state(false);
</script>

<section class="grid gap-2" aria-label={copy.room}>
	<div class="flex items-center justify-between gap-2">
		<h2 class="text-sm font-medium">{copy.room}</h2>
		{#if editable}
			<Button
				type="button"
				variant="ghost"
				size="sm"
				class="text-muted-foreground"
				aria-label={`${copy.edit}: ${copy.room}`}
				onclick={() => (open = true)}
			>
				<PencilIcon />{copy.edit}
			</Button>
		{/if}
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
			<Sheet.Description
				>{copy.room_edit_description}</Sheet.Description
			>
		</Sheet.Header>
		<div class="min-h-0 flex-1 overflow-y-auto px-4">
			{#if open}
				<RoomSettings
					{value}
					{builtin}
					{editable}
					save={async (settings) => {
						// Blank means the built-in prompt, which a starter stores as null.
						await save({
							conversation_prompt: settings.conversation_prompt.trim()
								? settings.conversation_prompt
								: null,
							turn_limit: settings.turn_limit,
							listen: settings.listen,
						});
						open = false;
					}}
				/>
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>
