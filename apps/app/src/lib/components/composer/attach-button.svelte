<script lang="ts">
	import type { Attachments } from '#lib/components/composer/attachments.svelte.js';
	import { new_copy } from '#lib/messaging.js';
	import PaperclipIcon from '@lucide/svelte/icons/paperclip';
	import { Button } from '@werkerai/ui/button';

	let { attachments }: { attachments: Attachments } = $props();

	let picker = $state<HTMLInputElement | null>(null);
</script>

{#if attachments.enabled}
	<!-- No name: it only adds to the list; the form's file input sends. -->
	<input
		bind:this={picker}
		type="file"
		multiple
		hidden
		onchange={(event) => {
			const { files } = event.currentTarget;

			if (files?.length) void attachments.add(files);
			event.currentTarget.value = '';
		}}
	/>
	<Button
		type="button"
		variant="ghost"
		size="icon-sm"
		class="rounded-full text-muted-foreground"
		aria-label={new_copy.attach}
		title={new_copy.attach}
		onclick={() => picker?.click()}
	>
		<PaperclipIcon />
	</Button>
{/if}
