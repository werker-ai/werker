<script lang="ts">
	import { lifecycle_copy as copy } from '#lib/messaging.js';
	import { get_archived } from '#lib/remote/saved-lifecycle.remote.js';
	import type { CreationOutcome } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Dialog from '@werkerai/ui/dialog';
	import Lifecycle from './lifecycle.svelte';

	let { kind }: { kind: CreationOutcome } = $props();
	let open = $state(false);
</script>

<Dialog.Root bind:open>
	<Dialog.Trigger>
		{#snippet child({ props })}
			<Button {...props} size="sm" variant="outline">
				{copy.archived}
			</Button>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>
				{copy.archived}
			</Dialog.Title>
		</Dialog.Header>
		{#if open}
			{const items = $derived(await get_archived(kind))}
			<div class="max-h-[60vh] overflow-y-auto">
				{#each items as item (item.id)}
					<div
						class="flex flex-wrap items-center gap-2 border-b py-2"
					>
						<span class="mr-auto">{item.name}</span><Lifecycle
							{kind}
							{...item}
							archived
						/>
					</div>
				{:else}
					<p class="text-sm text-muted-foreground">
						{copy.empty}
					</p>
				{/each}
			</div>
		{/if}
	</Dialog.Content>
</Dialog.Root>
