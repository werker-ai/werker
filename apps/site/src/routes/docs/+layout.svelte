<script lang="ts">
	import PaletteShortcut from '#lib/components/docs/palette-shortcut.svelte';
	import DocPalette from '#lib/components/docs/palette.svelte';
	import DocSidebar from '#lib/components/docs/sidebar.svelte';
	import { first_doc_path } from '#lib/docs/links.ts';
	import { chrome_copy, docs_copy } from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
	import { page } from '$app/state';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import SearchIcon from '@lucide/svelte/icons/search';
	import SunIcon from '@lucide/svelte/icons/sun';
	import * as Breadcrumb from '@werkerai/ui/breadcrumb';
	import { Button } from '@werkerai/ui/button';
	import * as Sidebar from '@werkerai/ui/sidebar';
	import { SidebarWidth } from '@werkerai/ui/sidebar-resize';
	import { toggleMode } from 'mode-watcher';
	import { onMount } from 'svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const width = new SidebarWidth('werker-docs-sidebar-width');

	let searching = $state(false);

	onMount(() => {
		width.restore();
	});

	const crumb = $derived.by(() => {
		if (page.route.id === '/docs/graph') return docs_copy.graph.title;

		return page.route.id === '/docs/search'
			? docs_copy.search.title
			: page.data.doc?.title;
	});
</script>

<DocPalette
	docs={data.groups.flatMap((group) => group.docs)}
	bind:open={searching}
/>

<Sidebar.Provider
	style={width.style}
	data-resizing={width.resizing || undefined}
	class="data-resizing:**:data-[slot^=sidebar-]:transition-none"
>
	<DocSidebar
		groups={data.groups}
		current={page.url.pathname}
		{width}
	/>
	<Sidebar.Inset class="min-w-0">
		<header
			class="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur"
		>
			<Sidebar.Trigger
				class="-ms-1"
				aria-label={docs_copy.toggle_sidebar}
			/>
			<Breadcrumb.Root class="hidden min-w-0 md:block">
				<Breadcrumb.List class="flex-nowrap">
					<Breadcrumb.Item>
						<Breadcrumb.Link href={first_doc_path}>
							{docs_copy.title}
						</Breadcrumb.Link>
					</Breadcrumb.Item>
					{#if crumb}
						<Breadcrumb.Separator />
						<Breadcrumb.Item class="min-w-0">
							<Breadcrumb.Page class="truncate">
								{crumb}
							</Breadcrumb.Page>
						</Breadcrumb.Item>
					{/if}
				</Breadcrumb.List>
			</Breadcrumb.Root>
			<Button
				variant="outline"
				class="ms-auto min-w-0 flex-1 justify-start text-muted-foreground md:max-w-72"
				onclick={() => (searching = true)}
			>
				<SearchIcon />
				<span class="truncate">{docs_copy.search.open}</span>
				<PaletteShortcut class="ms-auto" />
			</Button>
			<Button
				variant="ghost"
				size="icon"
				aria-label={docs_copy.switch_theme}
				onclick={toggleMode}
			>
				<SunIcon class="hidden dark:block" />
				<MoonIcon class="dark:hidden" />
			</Button>
			<Button variant="ghost" href={`${site.app_url}/sign-in`}>
				{chrome_copy.sign_in}
			</Button>
		</header>
		<div id="content" class="min-w-0 flex-1">
			{@render children()}
		</div>
	</Sidebar.Inset>
</Sidebar.Provider>
