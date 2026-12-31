<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import AdminNav from '#lib/components/shell/admin-nav.svelte';
	import {
		account_nav,
		admin_nav,
		docs_link,
		help_nav,
		observability_sections,
		workspace_nav,
	} from '#lib/components/shell/nav-items.js';
	import NavUser from '#lib/components/shell/nav-user.svelte';
	import SectionNav from '#lib/components/shell/section-nav.svelte';
	import {
		app_copy,
		maps_copy,
		product,
		runs_copy,
	} from '#lib/messaging.js';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import type { Membership } from '@werkerai/domain';
	import Logo from '@werkerai/ui/logo';
	import * as Sidebar from '@werkerai/ui/sidebar';

	let {
		email,
		membership,
		can_admin,
		instance_admin,
		attention,
		decision_count,
	}: {
		email: string;
		membership: Membership | null;
		can_admin: boolean;
		instance_admin: boolean;
		/** Runs working now, and runs waiting for the user. */
		attention: { active: number; waiting: number };
		decision_count: number;
	} = $props();

	const sidebar = Sidebar.useSidebar();

	const groups = $derived([
		{ label: app_copy.nav_workspace, items: workspace_nav },
		{ label: app_copy.nav_account, items: account_nav(can_admin) },
		{ label: maps_copy.nav_group, items: [...help_nav, docs_link] },
	]);

	const is_active = (href: string) =>
		page.url.pathname === href ||
		page.url.pathname.startsWith(`${href}/`);

	function badge_hint(href: string) {
		if (href === '/decisions' && decision_count > 0)
			return runs_copy.waiting_count(decision_count);

		if (href === '/runs') {
			if (attention.waiting > 0)
				return runs_copy.waiting_count(attention.waiting);

			if (attention.active > 0)
				return runs_copy.active_count(attention.active);
		}

		return null;
	}

	// On mobile the sidebar is a sheet; close it after navigating.
	afterNavigate(() => {
		if (sidebar.isMobile) sidebar.setOpenMobile(false);
	});
</script>

<Sidebar.Root collapsible="icon" variant="inset">
	<Sidebar.Header>
		<div
			class="flex h-12 items-center gap-2 overflow-clip p-2 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:p-0"
		>
			<Logo />
			<div
				class="grid flex-1 text-start text-sm leading-tight group-data-[collapsible=icon]:hidden"
			>
				<span
					class="truncate text-base font-semibold tracking-tighter lowercase"
				>
					{product.name}
				</span>
				{#if membership}
					<span class="truncate text-xs text-muted-foreground">
						{membership.workspace_name}
					</span>
				{/if}
			</div>
		</div>
	</Sidebar.Header>
	<Sidebar.Content>
		{#each groups as group (group.label)}
			<Sidebar.Group>
				<Sidebar.GroupLabel>{group.label}</Sidebar.GroupLabel>
				<Sidebar.GroupContent>
					<Sidebar.Menu>
						{#each group.items as item (item.href)}
							{const status_label = $derived(badge_hint(item.href))}
							<Sidebar.MenuItem>
								<Sidebar.MenuButton
									isActive={is_active(item.href)}
									tooltipContent={
										sidebar.state === 'collapsed'
											? item.title
											: (status_label ?? item.title)
									}
									tooltipContentProps={{
										hidden:
											sidebar.isMobile ||
											(sidebar.state !== 'collapsed' &&
												!status_label),
									}}
								>
									{#snippet child({ props })}
										<a
											{...props}
											href={item.href}
											target={
												item.href === docs_link.href
													? '_blank'
													: undefined
											}
											aria-current={
												page.url.pathname === item.href
													? 'page'
													: undefined
											}
										>
											<item.icon />
											<span>{item.title}</span>
										</a>
									{/snippet}
								</Sidebar.MenuButton>
								{#if item.href === '/decisions' && decision_count > 0}
									<Sidebar.MenuBadge>
										{decision_count}
										<span class="sr-only">{status_label}</span>
									</Sidebar.MenuBadge>
								{/if}
								{#if item.href === '/runs'}
									{#if attention.waiting > 0}
										<Sidebar.MenuBadge
											class="bg-warning/15 text-warning"
										>
											{attention.waiting}
											<span class="sr-only">{status_label}</span>
										</Sidebar.MenuBadge>
									{:else if attention.active > 0}
										<Sidebar.MenuBadge>
											<span class="relative flex size-2">
												<span
													class="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-75 motion-reduce:hidden"
												></span>
												<span
													class="relative inline-flex size-2 rounded-full bg-success"
												></span>
											</span>
											<span class="sr-only">{status_label}</span>
										</Sidebar.MenuBadge>
									{/if}
								{/if}
								<!-- A page's sections, while one of them is open. -->
								{#if
									item.href === admin_nav.href && is_active(item.href)
								}
									<AdminNav {instance_admin} />
								{:else if
									item.href === '/observability' &&
									is_active(item.href)
								}
									<!-- Each section keeps the range being looked at. -->
									<SectionNav
										sections={observability_sections}
										search={page.url.search}
									/>
								{/if}
							</Sidebar.MenuItem>
						{/each}
					</Sidebar.Menu>
				</Sidebar.GroupContent>
			</Sidebar.Group>
		{/each}
	</Sidebar.Content>

	<Sidebar.Footer>
		<NavUser {email} role={membership?.role ?? null} />
	</Sidebar.Footer>

	<Hint text={app_copy.toggle_sidebar}>
		{#snippet child(props)}
			<Sidebar.Rail
				{...props}
				title={undefined}
				tabindex={-1}
				onclick={(event) => {
					props.onclick?.(event);
					sidebar.toggle();
				}}
			/>
		{/snippet}
	</Hint>
</Sidebar.Root>
