<script lang="ts">
	import * as ContextMenu from '#lib/components/ui/context-menu/index.js';
	import ContextItems from './context-items.svelte';
	import type { RowAction } from './types.js';

	let {
		actions,
		onpick,
	}: { actions: RowAction[]; onpick: (action: RowAction) => void } =
		$props();
</script>

{#each actions as action, index (action.label)}
	{#if action.destructive && index > 0 && !actions[index - 1].destructive}
		<ContextMenu.Separator />
	{/if}
	{#if action.items}
		<ContextMenu.Sub>
			<ContextMenu.SubTrigger disabled={action.disabled}>
				{#if action.icon}
					<action.icon aria-hidden="true" />
				{/if}
				{action.label}
			</ContextMenu.SubTrigger>
			<ContextMenu.SubContent>
				<ContextItems actions={action.items} {onpick} />
			</ContextMenu.SubContent>
		</ContextMenu.Sub>
	{:else}
		<ContextMenu.Item
			variant={action.destructive ? 'destructive' : 'default'}
			disabled={action.disabled}
			onSelect={() => onpick(action)}
		>
			{#if action.icon}
				<action.icon aria-hidden="true" />
			{/if}
			{action.label}
		</ContextMenu.Item>
	{/if}
{/each}
