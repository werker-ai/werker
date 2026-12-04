<script lang="ts">
	import type { Attachments } from '#lib/components/composer/attachments.svelte.js';
	import { new_copy } from '#lib/messaging.js';
	import { chip_change } from '#lib/motion.js';
	import { format_bytes } from '#lib/run/files.js';
	import FileIcon from '@lucide/svelte/icons/file';
	import XIcon from '@lucide/svelte/icons/x';
	import { Badge } from '@werkerai/ui/badge';

	let {
		attachments,
		onremove,
	}: {
		attachments: Attachments;
		/** After one is taken back, such as to return focus to the box. */
		onremove: () => void;
	} = $props();

	const list = $derived(attachments.list);
</script>

<!-- The files sent with the request, each removable. -->
{#if list.length > 0}
	<ul class="flex flex-wrap gap-1.5" aria-label={new_copy.attached}>
		{#each list as item (item.key)}
			<li transition:chip_change>
				<Badge variant="outline" class="h-7 max-w-64 gap-1.5 ps-1">
					{#if item.preview}
						<img
							src={item.preview}
							alt=""
							class="size-5 shrink-0 rounded-sm object-cover"
						/>
					{:else}
						<FileIcon
							class="ms-0.5 size-3.5 shrink-0 text-muted-foreground"
						/>
					{/if}
					<span class="min-w-0 truncate">{item.file.name}</span>
					<span class="text-muted-foreground"
						>{format_bytes(item.file.size)}</span
					>
					<button
						type="button"
						class="-me-1 rounded-full p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						aria-label={new_copy.attach_remove(item.file.name)}
						onclick={() => {
							attachments.remove(item.key);
							onremove();
						}}
					>
						<XIcon class="size-3" />
					</button>
				</Badge>
			</li>
		{/each}
	</ul>
{/if}
