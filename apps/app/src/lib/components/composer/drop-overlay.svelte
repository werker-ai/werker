<script lang="ts">
	import type { Attachments } from '#lib/components/composer/attachments.svelte.js';
	import { new_copy } from '#lib/messaging.js';
	import { overlay_show } from '#lib/motion.js';
	import FileSpreadsheetIcon from '@lucide/svelte/icons/file-spreadsheet';
	import FileTextIcon from '@lucide/svelte/icons/file-text';
	import ImageIcon from '@lucide/svelte/icons/image';

	/** Shows where files go while they are dragged over the page. */
	let { attachments }: { attachments: Attachments } = $props();

	const limits = $derived(attachments.limits);
</script>

<svelte:window
	ondragenter={(event) => attachments.dragenter(event)}
	ondragover={(event) => attachments.dragover(event)}
	ondragleave={() => attachments.dragleave()}
	ondrop={(event) => attachments.drop(event)}
/>

{#if attachments.dragging && limits}
	<!-- Drops land on the window: the layer only shows where. -->
	<div
		class="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-sm"
		transition:overlay_show
		role="status"
	>
		<div
			class="grid max-w-md justify-items-center gap-3 rounded-2xl border-2 border-dashed border-primary/60 bg-card/60 px-10 py-12 text-center"
		>
			<div
				class="flex items-end gap-2 text-primary"
				aria-hidden="true"
			>
				<FileTextIcon class="size-7 -rotate-12" />
				<ImageIcon class="size-10" />
				<FileSpreadsheetIcon class="size-7 rotate-12" />
			</div>
			<p class="text-lg font-semibold">{new_copy.drop_title}</p>
			<p class="text-sm text-muted-foreground">
				{new_copy.drop_hint(limits.count, limits.file_mb)}
			</p>
		</div>
	</div>
{/if}
