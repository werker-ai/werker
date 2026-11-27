<script lang="ts">
	import type { ProjectFolder } from '#lib/project/tree.js';
	import { format_bytes } from '#lib/run/files.js';
	import FileIcon from '@lucide/svelte/icons/file';
	import FolderIcon from '@lucide/svelte/icons/folder';
	import Self from './project-folder.svelte';

	let {
		folder,
		selected,
		onselect,
	}: {
		folder: ProjectFolder;
		/** The path of the file being read, if any. */
		selected: string | null;
		onselect: (path: string) => void;
	} = $props();
</script>

<ul class="grid gap-0.5">
	{#each folder.folders as child (child.path)}
		<li>
			<details open class="group">
				<summary
					class="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
				>
					<FolderIcon class="size-4 shrink-0 text-muted-foreground" />
					<span class="min-w-0 truncate font-medium">
						{child.name}
					</span>
				</summary>
				<div class="ms-4 border-s ps-1">
					<Self folder={child} {selected} {onselect} />
				</div>
			</details>
		</li>
	{/each}
	{#each folder.files as file (file.path)}
		<li>
			<button
				type="button"
				aria-current={selected === file.path ? 'true' : undefined}
				class={[
					'flex w-full items-center gap-2 rounded-md px-2 py-1 text-start text-sm hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
					selected === file.path &&
						'bg-accent text-accent-foreground',
				]}
				onclick={() => onselect(file.path)}
			>
				<FileIcon class="size-4 shrink-0 text-muted-foreground" />
				<span class="min-w-0 flex-1 truncate">{file.name}</span>
				<span
					class="shrink-0 text-xs text-muted-foreground tabular-nums"
				>
					{format_bytes(file.size)}
				</span>
			</button>
		</li>
	{/each}
</ul>
