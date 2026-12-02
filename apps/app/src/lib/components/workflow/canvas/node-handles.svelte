<script lang="ts">
	import { Handle, Position } from '@xyflow/svelte';

	// Every side can take an edge in or out; the layout picks which
	// (`in-left`, `out-bottom`, …). They are hidden: the edges show
	// the flow.
	let {
		inputs = true,
		outputs = true,
	}: { inputs?: boolean; outputs?: boolean } = $props();

	const sides = [
		['left', Position.Left],
		['right', Position.Right],
		['top', Position.Top],
		['bottom', Position.Bottom],
	] as const;
</script>

{#each sides as [side, position] (side)}
	{#if inputs}
		<Handle
			type="target"
			id={`in-${side}`}
			{position}
			isConnectable={false}
			aria-hidden="true"
			class="opacity-0!"
		/>
	{/if}
	{#if outputs}
		<Handle
			type="source"
			id={`out-${side}`}
			{position}
			isConnectable={false}
			aria-hidden="true"
			class="opacity-0!"
		/>
	{/if}
{/each}
