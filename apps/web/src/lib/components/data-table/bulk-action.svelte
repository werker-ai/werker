<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import DropdownItems from './dropdown-items.svelte';
	import type { RowAction } from './types.js';

	/** One action on the selected rows, as a toolbar button. */
	let {
		action,
		onpick,
	}: { action: RowAction; onpick: (action: RowAction) => void } =
		$props();
</script>

{#if action.items}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="outline"
					size="sm"
					class="h-8"
					disabled={action.disabled}
				>
					{#if action.icon}
						<action.icon aria-hidden="true" />
					{/if}
					{action.label}
					<ChevronDownIcon aria-hidden="true" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="start" class="min-w-40">
			<DropdownItems actions={action.items} {onpick} />
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{:else}
	<Button
		variant={action.destructive ? 'destructive' : 'outline'}
		size="sm"
		class="h-8"
		disabled={action.disabled}
		onclick={() => onpick(action)}
	>
		{#if action.icon}
			<action.icon aria-hidden="true" />
		{/if}
		{action.label}
	</Button>
{/if}
