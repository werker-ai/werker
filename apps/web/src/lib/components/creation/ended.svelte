<!-- Creation that failed or was stopped: why, and back to the request. -->
<script lang="ts">
	import { creation_copy } from '#lib/messaging.js';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';

	let {
		refused,
		edit_href,
	}: {
		/** Why it failed; null when it was stopped. */
		refused: string | null;
		/** New, with the request filled in. */
		edit_href: string;
	} = $props();
</script>

<Alert.Root variant={refused === null ? 'default' : 'destructive'}>
	{#if refused !== null}
		<Alert.Title class="wrap-anywhere whitespace-pre-wrap">
			{refused}
		</Alert.Title>
	{/if}
	<Alert.Description>
		{refused === null
			? creation_copy.stopped_description
			: creation_copy.failed_description}
	</Alert.Description>
</Alert.Root>
<div>
	<Button variant="outline" href={edit_href}>
		<PencilIcon />{creation_copy.edit}
	</Button>
</div>
