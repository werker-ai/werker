<script lang="ts">
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import { Button } from '@werkerai/ui/button';
	import * as DropdownMenu from '@werkerai/ui/dropdown-menu';
	import DropdownItems from './dropdown-items.svelte';
	import type { RowAction } from './types.js';

	/** The row's actions behind a button, for touch screens and keyboards. */
	let {
		actions,
		label,
		onpick,
	}: {
		actions: RowAction[];
		label: string;
		onpick: (action: RowAction) => void;
	} = $props();
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon"
				aria-label={label}
			>
				<EllipsisIcon aria-hidden="true" />
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end">
		<DropdownItems {actions} {onpick} />
	</DropdownMenu.Content>
</DropdownMenu.Root>
