<script lang="ts">
	import AppSidebar from '#lib/components/app-sidebar.svelte';
	import CommandPalette from '#lib/components/command-palette.svelte';
	import {
		account_nav,
		workspace_nav,
	} from '#lib/components/nav-items.js';
	import RunActivity from '#lib/components/run/run-activity.svelte';
	import RunWatch from '#lib/components/run/run-watch.svelte';
	import * as Breadcrumb from '#lib/components/ui/breadcrumb/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Kbd } from '#lib/components/ui/kbd/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { Toaster } from '#lib/components/ui/sonner/index.js';
	import { app_copy } from '#lib/messaging.js';
	import { run_attention } from '#lib/run-feed.js';
	import { watch_runs } from '#lib/runs.remote.js';
	import { provide_shortcut } from '#lib/shortcut.js';
	import { page } from '$app/state';
	import SearchIcon from '@lucide/svelte/icons/search';

	let { data, children } = $props();

	// The platform does not change during a visit, so read it once.
	// svelte-ignore state_referenced_locally
	const shortcut = provide_shortcut(data.apple);

	let palette_open = $state(false);

	// The tenant's runs, followed on every page: the sidebar counts
	// them and RunWatch announces changes. Read without awaiting, so no
	// page waits for it. Without a tenant there is nothing to follow.
	const feed = $derived(data.membership ? watch_runs() : undefined);
	const runs = $derived(feed?.current?.runs);
	const attention = $derived(run_attention(runs ?? []));

	const titles = new Map(
		[...workspace_nav, ...account_nav(true)].map((item) => [
			item.href.slice(1),
			item.title,
		]),
	);

	// One crumb per path segment; unknown segments (such as a run ID)
	// are shortened.
	const crumbs = $derived(
		page.url.pathname
			.split('/')
			.filter(Boolean)
			.map((segment, index, parts) => ({
				label: titles.get(segment) ?? segment.slice(0, 8),
				href: `/${parts.slice(0, index + 1).join('/')}`,
				is_last: index === parts.length - 1,
			})),
	);
</script>

<Sidebar.Provider>
	<AppSidebar
		email={data.email}
		memberships={data.memberships}
		membership={data.membership}
		can_admin={data.can_admin}
		{attention}
	/>
	<Sidebar.Inset>
		<header
			class="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4"
		>
			<Sidebar.Trigger class="-ms-1" />
			<Separator
				orientation="vertical"
				class="me-2 data-[orientation=vertical]:h-4"
			/>
			<Breadcrumb.Root class="min-w-0 flex-1">
				<Breadcrumb.List>
					{#each crumbs as crumb (crumb.href)}
						<Breadcrumb.Item>
							{#if crumb.is_last}
								<Breadcrumb.Page>{crumb.label}</Breadcrumb.Page>
							{:else}
								<Breadcrumb.Link href={crumb.href}>
									{crumb.label}
								</Breadcrumb.Link>
							{/if}
						</Breadcrumb.Item>
						{#if !crumb.is_last}
							<Breadcrumb.Separator />
						{/if}
					{/each}
				</Breadcrumb.List>
			</Breadcrumb.Root>
			<RunActivity runs={runs ?? []} />
			<Button
				variant="outline"
				size="sm"
				class="w-9 justify-start gap-2 px-2 text-muted-foreground sm:w-56"
				onclick={() => (palette_open = true)}
			>
				<SearchIcon />
				<span class="hidden flex-1 text-start sm:inline">
					{app_copy.search}
				</span>
				<Kbd class="hidden sm:inline-flex">{shortcut('K')}</Kbd>
			</Button>
		</header>
		<div class="flex flex-1 flex-col">
			{@render children()}
		</div>
	</Sidebar.Inset>
</Sidebar.Provider>

<CommandPalette bind:open={palette_open} can_admin={data.can_admin} />
{#if data.membership}
	<RunWatch />
{/if}
<Toaster position="bottom-right" closeButton />
