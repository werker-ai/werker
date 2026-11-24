<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { table_copy } from '#lib/messaging.js';
	import FunnelIcon from '@lucide/svelte/icons/funnel';

	let {
		label,
		options,
		chosen,
		text,
		onchange,
	}: {
		label: string;
		options: readonly { value: string; count: number }[];
		chosen: readonly string[];
		/** How a value reads, when it is not shown as it is stored. */
		text?: (value: string) => string;
		onchange: (chosen: string[]) => void;
	} = $props();

	const toggle = (value: string, on: boolean) =>
		onchange(
			on
				? [...chosen, value]
				: chosen.filter((choice) => choice !== value),
		);
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="outline"
				size="sm"
				class={['h-8', chosen.length && 'border-primary']}
			>
				<FunnelIcon aria-hidden="true" />
				{label}
				{#if chosen.length}
					<span class="font-mono text-xs text-primary">
						<span class="sr-only">,</span>
						{chosen.length}
						<span class="sr-only">{table_copy.chosen}</span>
					</span>
				{/if}
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start" class="min-w-48">
		<DropdownMenu.Label>{label}</DropdownMenu.Label>
		{#each options as option (option.value)}
			<DropdownMenu.CheckboxItem
				checked={chosen.includes(option.value)}
				onCheckedChange={(on) => toggle(option.value, on)}
			>
				<span class="flex-1">
					{text?.(option.value) ?? option.value}
				</span>
				<span class="font-mono text-xs text-muted-foreground">
					{option.count}
				</span>
			</DropdownMenu.CheckboxItem>
		{/each}
		{#if chosen.length}
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={() => onchange([])}>
				{table_copy.show_all}
			</DropdownMenu.Item>
		{/if}
	</DropdownMenu.Content>
</DropdownMenu.Root>
