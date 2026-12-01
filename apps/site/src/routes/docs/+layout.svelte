<script lang="ts">
	import DocNav from '#lib/components/docs/doc-nav.svelte';
	import DocPalette from '#lib/components/docs/doc-palette.svelte';
	import Wiki0Credit from '#lib/components/docs/wiki0-credit.svelte';
	import { docs_copy } from '#lib/messaging.ts';
	import { page } from '$app/state';
	import MenuIcon from '@lucide/svelte/icons/menu';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { Button } from '@werkerai/ui/button';
	import { Kbd } from '@werkerai/ui/kbd';
	import * as Sheet from '@werkerai/ui/sheet';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let searching = $state(false);
	let nav_open = $state(false);
</script>

<DocPalette docs={data.docs} bind:open={searching} />

<div
	class="mx-auto grid max-w-7xl px-5 sm:px-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10"
>
	<div
		class="sticky top-0 z-10 -mx-5 flex gap-2 border-b bg-background px-5 py-3 sm:-mx-10 sm:px-10 lg:hidden"
	>
		<Sheet.Root bind:open={nav_open}>
			<Sheet.Trigger>
				{#snippet child({ props })}
					<Button variant="outline" {...props}>
						<MenuIcon />
						{docs_copy.open_nav}
					</Button>
				{/snippet}
			</Sheet.Trigger>
			<Sheet.Content side="left" class="overflow-y-auto p-5">
				<Sheet.Title>{docs_copy.title}</Sheet.Title>
				<DocNav
					docs={data.docs}
					current={page.url.pathname}
					onpick={() => (nav_open = false)}
				/>
			</Sheet.Content>
		</Sheet.Root>
		{@render search()}
	</div>
	<aside class="hidden border-e lg:block">
		<div
			class="sticky top-0 grid max-h-dvh scrollbar-thin gap-4 overflow-y-auto py-8 pe-5"
		>
			{@render search()}
			<DocNav docs={data.docs} current={page.url.pathname} />
		</div>
	</aside>
	<div class="min-w-0 py-8">
		{@render children()}
		<Wiki0Credit />
	</div>
</div>

{#snippet search()}
	<Button
		variant="outline"
		class="flex-1 justify-start text-muted-foreground"
		onclick={() => (searching = true)}
	>
		<SearchIcon />
		{docs_copy.search.open}
		<Kbd class="ms-auto">⌘K</Kbd>
	</Button>
{/snippet}
