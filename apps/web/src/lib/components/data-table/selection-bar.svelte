<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { table_copy } from '#lib/messaging.js';
	import BulkAction from './bulk-action.svelte';
	import type { RowAction } from './types.js';

	/** Toolbar controls for the checked rows; nothing when none are checked. */
	let {
		count,
		actions,
		onpick,
		onclear,
	}: {
		count: number;
		actions: RowAction[];
		onpick: (action: RowAction) => void;
		onclear: () => void;
	} = $props();
</script>

{#if count}
	<span class="text-xs font-medium" role="status">
		{table_copy.selected(count)}
	</span>
	{#each actions as action (action.label)}
		<BulkAction {action} {onpick} />
	{/each}
	<Button variant="ghost" size="sm" class="h-7" onclick={onclear}>
		{table_copy.clear_selection}
	</Button>
{/if}
