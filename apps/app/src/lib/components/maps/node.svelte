<script lang="ts">
	import NodeHandles from '#lib/components/workflow/canvas/node-handles.svelte';
	import type { MapKind } from '#lib/maps/types.js';
	import { maps_copy } from '#lib/messaging.js';
	import { get_map } from './context.js';
	import { kind_edge } from './kind-style.js';

	interface Props {
		id: string;
		data: {
			title: string;
			summary: string;
			kind: MapKind;
			planned: boolean;
		};
	}

	let { id, data }: Props = $props();

	const map = get_map();
	const selected = $derived(map.selected === id);
	const shown = $derived(map.shown.has(data.kind));
</script>

<div
	class={[
		'w-60 rounded-xl border border-s-4 bg-card p-3 text-card-foreground transition-[opacity,border-color]',
		kind_edge[data.kind],
		selected && 'ring-2 ring-ring',
		data.planned && 'border-dashed',
		!shown && 'opacity-25',
	]}
>
	<p class="flex items-center gap-2 text-xs text-muted-foreground">
		{maps_copy.kinds[data.kind]}
		{#if data.planned}
			<span class="rounded-full border px-1.5 text-[0.6875rem]">
				{maps_copy.planned}
			</span>
		{/if}
	</p>
	<p class="mt-0.5 text-sm leading-snug font-medium">{data.title}</p>
	<p class="mt-1 line-clamp-2 text-xs text-muted-foreground">
		{data.summary}
	</p>
	<NodeHandles />
</div>
