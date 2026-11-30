<!-- The sections of a saved agent, workflow or factory, in `?tab=` so a link opens one. -->
<script lang="ts">
	import { item_copy } from '#lib/messaging.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import * as Tabs from '@werkerai/ui/tabs';
	import type { Snippet } from 'svelte';
	import {
		chosen_tab,
		tab_address,
		type ItemTab,
	} from './chosen-tab.js';

	let {
		tabs,
		children,
	}: {
		tabs: readonly ItemTab[];
		/** One tab's content, by its value. */
		children: Snippet<[string]>;
	} = $props();

	const current = $derived(
		chosen_tab(tabs, page.url.searchParams.get('tab')),
	);

	function choose(value: string) {
		void goto(tab_address(tabs, page.url.href, value), {
			replace: true,
			reset: false,
		});
	}
</script>

<Tabs.Root bind:value={() => current, choose} class="min-w-0 gap-5">
	<Tabs.List
		aria-label={item_copy.tabs}
		class="max-w-full justify-start overflow-x-auto"
	>
		{#each tabs as tab (tab.value)}
			<Tabs.Trigger value={tab.value}>{tab.label}</Tabs.Trigger>
		{/each}
	</Tabs.List>
	{#each tabs as tab (tab.value)}
		<Tabs.Content value={tab.value} class="min-w-0">
			{#if tab.keep || tab.value === current}
				<svelte:boundary>
					{@render children(tab.value)}
					{#snippet pending()}
						<p role="status" class="text-sm text-muted-foreground">
							{item_copy.loading}
						</p>
					{/snippet}
				</svelte:boundary>
			{/if}
		</Tabs.Content>
	{/each}
</Tabs.Root>
