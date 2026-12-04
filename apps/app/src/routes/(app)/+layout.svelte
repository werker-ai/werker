<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import RunActivity from '#lib/components/run/run-activity.svelte';
	import RunWatch from '#lib/components/run/run-watch.svelte';
	import AppSidebar from '#lib/components/shell/app-sidebar.svelte';
	import CommandPalette from '#lib/components/shell/command-palette.svelte';
	import {
		account_nav,
		admin_sections,
		help_nav,
		observability_sections,
		workspace_nav,
	} from '#lib/components/shell/nav-items.js';
	import NavigationProgress from '#lib/components/shell/navigation-progress.svelte';
	import type { LiveEvents } from '#lib/live-events.js';
	import {
		app_copy,
		creation_copy,
		factories_copy,
		team_board_copy,
		team_page_copy,
		workflows_copy,
	} from '#lib/messaging.js';
	import { page_motion } from '#lib/page-motion.js';
	import {
		get_factory,
		get_factory_thread,
	} from '#lib/remote/factories.remote.js';
	import { get_starter_overview } from '#lib/remote/factory-starters.remote.js';
	import {
		get_agent,
		get_workflow,
	} from '#lib/remote/workflows.remote.js';
	import { run_attention } from '#lib/run/feed.js';
	import { remember_time_zone } from '#lib/time-zone.js';
	import {
		workspace_activity,
		type WorkspaceActivity,
	} from '#lib/run/workspace-activity.js';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import SearchIcon from '@lucide/svelte/icons/search';
	import * as Breadcrumb from '@werkerai/ui/breadcrumb';
	import { Button } from '@werkerai/ui/button';
	import { Kbd } from '@werkerai/ui/kbd';
	import { Separator } from '@werkerai/ui/separator';
	import { shortcut_label } from '@werkerai/ui/shortcut';
	import * as Sidebar from '@werkerai/ui/sidebar';
	import { Toaster } from '@werkerai/ui/sonner';
	import { onMount } from 'svelte';

	let { data, children } = $props();

	// The platform does not change during a visit, so read it once.
	// svelte-ignore state_referenced_locally
	const shortcut = shortcut_label(data.apple);

	let palette_open = $state(false);

	let panel = $state<HTMLElement | null>(null);

	// A new page starts at the top. Changing only the query string, such
	// as opening a span or switching a tab, keeps the reader's place.
	afterNavigate(({ type, from, to }) => {
		if (type === 'popstate') return;

		if (from?.url.pathname === to?.url.pathname) return;
		panel?.scrollTo({ top: 0, behavior: 'instant' });
	});

	onNavigate((navigation) => page_motion(navigation));

	// The workspace's runs and decisions, followed on every page: the
	// sidebar counts them and RunWatch announces changes. Read without
	// awaiting, so no page waits for it. Without a workspace there is
	// nothing to follow.
	let activity = $state<LiveEvents<WorkspaceActivity>>({
		connected: false,
	});

	onMount(remember_time_zone);

	onMount(() =>
		data.membership
			? workspace_activity.subscribe((value) => (activity = value))
			: undefined,
	);

	const runs = $derived(activity.runs);
	const decision_count = $derived(activity.decisions?.length ?? 0);

	const attention = $derived(run_attention(runs ?? []));

	const titles = new Map([
		...[...workspace_nav, ...account_nav(true), ...help_nav].map(
			(item) => [item.href.slice(1), item.title] as const,
		),
		...[...admin_sections, ...observability_sections].map(
			(section) => [section.slug, section.title] as const,
		),
		['presets', factories_copy.presets] as const,
		['builder', workflows_copy.builder] as const,
		['teams', team_board_copy.page_title] as const,
		['team', team_page_copy.factory_title] as const,
	]);

	const on_starter = $derived(
		page.url.pathname.startsWith('/factories/teams/'),
	);

	const factory_id = $derived(
		page.url.pathname.startsWith('/factories/') && !on_starter
			? page.params.id
			: undefined,
	);

	const starter_id = $derived(
		on_starter ? page.params.id : undefined,
	);

	const starter = $derived(
		data.membership && starter_id
			? get_starter_overview(starter_id)
			: undefined,
	);

	const factory = $derived(
		data.membership && factory_id
			? get_factory(factory_id)
			: undefined,
	);

	const thread = $derived(
		data.membership && factory_id && page.params.thread_id
			? get_factory_thread({
					factory_id,
					thread_id: page.params.thread_id,
				})
			: undefined,
	);

	const agent = $derived(
		data.membership && page.route.id === '/(app)/agents/[id]'
			? get_agent(page.params.id ?? '')
			: undefined,
	);

	const workflow = $derived(
		data.membership &&
			page.route.id?.startsWith('/(app)/workflows/[id]')
			? get_workflow(page.params.id ?? '')
			: undefined,
	);

	// A run is called by the agent or workflow it runs; one being
	// created has neither yet.
	const item_name = $derived(
		agent?.current?.name ??
			workflow?.current?.name ??
			page.data.run?.workflow_name ??
			page.data.run?.agent_name ??
			(page.route.id === '/(app)/new/[id]'
				? creation_copy.title
				: undefined),
	);

	// Reuse the page's queries for meaningful breadcrumbs. The
	// threads segment has no index route, so it is not a navigation target.
	const crumbs = $derived(
		page.url.pathname
			.split('/')
			.filter(Boolean)
			.map((segment, index, parts) => ({
				label:
					(segment === factory_id
						? factory?.current?.name
						: undefined) ??
					(segment === starter_id
						? starter?.current?.name
						: undefined) ??
					(segment === page.params.thread_id
						? thread?.current?.thread.subject
						: undefined) ??
					(segment === page.params.id ? item_name : undefined) ??
					titles.get(segment) ??
					segment.slice(0, 8),
				href: `/${parts.slice(0, index + 1).join('/')}`,
				is_last: index === parts.length - 1,
			}))
			.filter(
				(crumb) =>
					!factory_id ||
					crumb.href !== `/factories/${factory_id}/threads`,
			),
	);
</script>

<Sidebar.Provider>
	<AppSidebar
		email={data.email}
		membership={data.membership}
		can_admin={data.can_admin}
		instance_admin={data.instance_admin}
		{attention}
		{decision_count}
	/>
	<!-- On desktop the panel is the page: it keeps its rounded frame and
	     scrolls inside it, so a new page has to start at its top. -->
	<Sidebar.Inset
		bind:ref={panel}
		class="min-w-0 md:h-[calc(100svh-1rem)] md:overflow-y-auto"
	>
		<header
			class="motion-header sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-card/95 px-4 backdrop-blur sm:px-6"
		>
			<Hint text={app_copy.toggle_sidebar}>
				{#snippet child(props)}
					<Sidebar.Trigger {...props} class="-ms-1" />
				{/snippet}
			</Hint>
			<Separator
				orientation="vertical"
				class="me-2 data-[orientation=vertical]:h-4"
			/>
			<Breadcrumb.Root class="min-w-0 flex-1">
				<Breadcrumb.List class="flex-nowrap overflow-hidden">
					{#each crumbs as crumb, index (crumb.href)}
						<Breadcrumb.Item
							class={[
								'min-w-0',
								!crumb.is_last && 'hidden sm:inline-flex',
								index === 0 && crumbs.length > 1 && 'shrink-0',
							]}
						>
							<Hint text={crumb.label}>
								{#snippet child(props)}
									{#if crumb.is_last}
										<Breadcrumb.Page
											{...props}
											class="truncate"
											tabindex={0}
										>
											{crumb.label}
										</Breadcrumb.Page>
									{:else}
										<Breadcrumb.Link
											{...props}
											class="truncate"
											href={crumb.href}
										>
											{crumb.label}
										</Breadcrumb.Link>
									{/if}
								{/snippet}
							</Hint>
						</Breadcrumb.Item>
						{#if !crumb.is_last}
							<Breadcrumb.Separator class="hidden sm:block" />
						{/if}
					{/each}
				</Breadcrumb.List>
			</Breadcrumb.Root>
			<RunActivity runs={runs ?? []} />
			<Button
				variant="outline"
				size="sm"
				class="w-9 shrink-0 justify-start gap-2 px-2 text-muted-foreground sm:w-56"
				aria-label={app_copy.search}
				onclick={() => (palette_open = true)}
			>
				<SearchIcon />
				<span class="hidden flex-1 text-start sm:inline">
					{app_copy.search}
				</span>
				<Kbd class="hidden sm:inline-flex">{shortcut('K')}</Kbd>
			</Button>
		</header>
		<div class="motion-page flex min-w-0 flex-1 flex-col">
			{@render children()}
		</div>
	</Sidebar.Inset>
</Sidebar.Provider>

<NavigationProgress />

<CommandPalette
	bind:open={palette_open}
	can_admin={data.can_admin}
	instance_admin={data.instance_admin}
/>

{#if data.membership}
	<RunWatch />
{/if}

<Toaster position="bottom-right" closeButton />
