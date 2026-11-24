<script lang="ts">
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import DropdownItems from './dropdown-items.svelte';
	import type { RowAction } from './types.js';

	let {
		actions,
		onpick,
	}: { actions: RowAction[]; onpick: (action: RowAction) => void } =
		$props();
</script>

{#each actions as action, index (action.label)}
	{#if action.destructive && index > 0 && !actions[index - 1].destructive}
		<DropdownMenu.Separator />
	{/if}
	{#if action.items}
		<DropdownMenu.Sub>
			<DropdownMenu.SubTrigger disabled={action.disabled}>
				{#if action.icon}
					<action.icon aria-hidden="true" />
				{/if}
				{action.label}
			</DropdownMenu.SubTrigger>
			<DropdownMenu.SubContent>
				<DropdownItems actions={action.items} {onpick} />
			</DropdownMenu.SubContent>
		</DropdownMenu.Sub>
	{:else}
		<DropdownMenu.Item
			variant={action.destructive ? 'destructive' : 'default'}
			disabled={action.disabled}
			onSelect={() => onpick(action)}
		>
			{#if action.icon}
				<action.icon aria-hidden="true" />
			{/if}
			{action.label}
		</DropdownMenu.Item>
	{/if}
{/each}
