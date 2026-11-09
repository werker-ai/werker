<script lang="ts">
	import { workflows_copy } from '#lib/messaging.js';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import type { NodeProps } from '@xyflow/svelte';
	import { get_canvas } from './canvas-context.js';
	import NodeHandles from './node-handles.svelte';

	let { id }: NodeProps = $props();
	const canvas = get_canvas();
</script>

<div class="relative" data-node={id}>
	<button
		type="button"
		class="nodrag flex w-64 items-center gap-3 rounded-xl border-2 border-dashed border-violet-400/70 bg-card/60 p-3 text-start text-muted-foreground shadow-sm transition-colors hover:border-violet-500 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
		onclick={(event) => {
			event.stopPropagation();
			canvas.add();
		}}
	>
		<span
			class="flex size-9 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-violet-400/70 bg-violet-500/10 text-violet-600 dark:text-violet-300"
		>
			<PlusIcon class="size-4" />
		</span>
		<span class="text-sm">{workflows_copy.add_step}</span>
	</button>
	<NodeHandles outputs={false} />
</div>
