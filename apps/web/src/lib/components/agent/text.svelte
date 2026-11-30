<!-- An agent's role or task, to read. -->
<script lang="ts">
	import LongText from '#lib/components/agent/long-text.svelte';
	import { item_copy } from '#lib/messaging.js';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';

	let {
		title,
		text,
		empty = '',
		onedit,
	}: {
		title: string;
		text: string;
		empty?: string;
		/** Opens the form; left out for someone who may not edit. */
		onedit?: (() => void) | undefined;
	} = $props();
</script>

<Card.Root class="gap-3">
	<Card.Header>
		<Card.Title>{title}</Card.Title>
		{#if onedit}
			<Card.Action>
				<Button
					variant="outline"
					size="sm"
					aria-label={`${item_copy.edit} ${title.toLowerCase()}`}
					onclick={onedit}
				>
					<PencilIcon />{item_copy.edit}
				</Button>
			</Card.Action>
		{/if}
	</Card.Header>
	<Card.Content class="grid grid-cols-1 gap-3">
		{#if text}
			<LongText {text} />
		{:else}
			<p class="text-sm text-muted-foreground">{empty}</p>
		{/if}
	</Card.Content>
</Card.Root>
