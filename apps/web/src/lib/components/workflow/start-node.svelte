<script lang="ts">
	import { workflows_copy } from '#lib/messaging.js';
	import PlayIcon from '@lucide/svelte/icons/play';
	import type { NodeProps } from '@xyflow/svelte';
	import NodeHandles from './node-handles.svelte';

	let { id }: NodeProps = $props();
</script>

<!-- Every workflow starts by hand for now; triggers are planned. -->
<div
	data-node={id}
	class="flex w-64 items-center gap-3 rounded-xl border-2 border-border bg-card p-3 text-card-foreground shadow-sm"
>
	<span
		class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success text-success-foreground"
	>
		<PlayIcon class="size-4" />
	</span>
	<div class="grid min-w-0">
		<span class="truncate text-sm font-medium"
			>{workflows_copy.start}</span
		>
		<span class="truncate text-xs text-muted-foreground">
			{workflows_copy.start_detail}
		</span>
	</div>
	<NodeHandles inputs={false} />
</div>
