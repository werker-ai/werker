<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import type { DocGroup } from '#lib/docs/types.ts';
	import { chrome_copy, docs_copy } from '#lib/messaging.ts';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import FileTextIcon from '@lucide/svelte/icons/file-text';
	import NetworkIcon from '@lucide/svelte/icons/network';
	import Logo from '@werkerai/ui/logo';
	import * as Sidebar from '@werkerai/ui/sidebar';
	import {
		SidebarResizeHandle,
		type SidebarWidth,
	} from '@werkerai/ui/sidebar-resize';
	import * as Tooltip from '@werkerai/ui/tooltip';
	import Wiki0Credit from './wiki0-credit.svelte';

	type Props = {
		groups: readonly DocGroup[];
		/** The path of the page being read. */
		current: string;
		width: SidebarWidth;
	};

	let { groups, current, width }: Props = $props();

	const sidebar = Sidebar.useSidebar();
	const graph_path = resolve('/docs/graph');

	let filter = $state('');

	const shown = $derived.by(() => {
		const words = filter.trim().toLowerCase();

		return groups.flatMap(({ title, docs }) => {
			const found = docs.filter((doc) =>
				`${doc.title} ${doc.slug}`.toLowerCase().includes(words),
			);

			return found.length > 0 ? [{ title, docs: found }] : [];
		});
	});

	// On a phone the sidebar is a sheet; it closes when a doc opens.
	afterNavigate(() => {
		if (sidebar.isMobile) sidebar.setOpenMobile(false);
	});
</script>

{#snippet item(
	href: string,
	title: string,
	Icon: typeof FileTextIcon,
)}
	<Sidebar.MenuItem>
		<!-- A long title is cut short, so it shows whole on hover. -->
		<Sidebar.MenuButton
			isActive={current === href}
			tooltipContent={title}
			tooltipContentProps={{ hidden: sidebar.isMobile }}
		>
			{#snippet child({ props })}
				<a
					{...props}
					{href}
					aria-current={current === href ? 'page' : undefined}
				>
					<Icon />
					<span>{title}</span>
				</a>
			{/snippet}
		</Sidebar.MenuButton>
	</Sidebar.MenuItem>
{/snippet}

<Sidebar.Root>
	<Sidebar.Header class="gap-3 p-3">
		<a
			href={resolve('/(site)')}
			aria-label={chrome_copy.home}
			class="flex items-center gap-2"
		>
			<Logo wordmark class="font-display" />
		</a>
		<Sidebar.Input
			bind:value={filter}
			type="search"
			name="filter"
			placeholder={docs_copy.filter}
			aria-label={docs_copy.filter}
		/>
	</Sidebar.Header>
	<Sidebar.Content class="scrollbar-thin">
		<Tooltip.Provider delayDuration={500}>
			<nav aria-label={docs_copy.nav_label}>
				{#each shown as group (group.title)}
					<Sidebar.Group>
						<Sidebar.GroupLabel>{group.title}</Sidebar.GroupLabel>
						<Sidebar.Menu>
							{#each group.docs as doc (doc.slug)}
								{@render item(
									doc_path(doc.slug),
									doc.title,
									FileTextIcon,
								)}
							{/each}
						</Sidebar.Menu>
					</Sidebar.Group>
				{:else}
					<p class="p-4 text-sm text-muted-foreground">
						{docs_copy.no_match}
					</p>
				{/each}
			</nav>
		</Tooltip.Provider>
	</Sidebar.Content>
	<Sidebar.Footer class="border-t">
		<Sidebar.Menu>
			{@render item(graph_path, docs_copy.graph.title, NetworkIcon)}
		</Sidebar.Menu>
		<Wiki0Credit />
	</Sidebar.Footer>
	<SidebarResizeHandle {width} label={docs_copy.resize_sidebar} />
</Sidebar.Root>
