<!-- Settings: the signed-in member's own API keys. -->
<script lang="ts">
	import {
		get_own_api_keys,
		revoke_own_api_key,
	} from '#lib/remote/api-keys.remote.js';
	import { api_keys_copy } from '#lib/messaging.js';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import KeyTable from './key-table.svelte';
	import NewKey from './new-key.svelte';

	const keys = $derived(await get_own_api_keys());

	let adding = $state(false);
</script>

{#snippet add()}
	<Button size="sm" onclick={() => (adding = true)}>
		<PlusIcon />
		{api_keys_copy.add}
	</Button>
{/snippet}

<Card.Root>
	<Card.Header>
		<Card.Title>{api_keys_copy.title}</Card.Title>
		<Card.Description>{api_keys_copy.description}</Card.Description>
		{#if !keys.length}
			<Card.Action>{@render add()}</Card.Action>
		{/if}
	</Card.Header>
	<Card.Content>
		{#if keys.length}
			<div class="overflow-hidden rounded-lg border">
				<KeyTable
					{keys}
					label={api_keys_copy.table_label}
					revoke={(key) => revoke_own_api_key(key.id)}
					actions={add}
				/>
			</div>
		{:else}
			<p class="text-sm text-muted-foreground">
				{api_keys_copy.empty}
			</p>
		{/if}
	</Card.Content>
</Card.Root>

<NewKey bind:open={adding} />
