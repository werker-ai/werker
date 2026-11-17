<script lang="ts">
	import FactorySidebarNav from '#lib/components/factory-sidebar-nav.svelte';
	import {
		account_nav,
		workspace_nav,
	} from '#lib/components/nav-items.js';
	import NavUser from '#lib/components/nav-user.svelte';
	import TenantSwitcher from '#lib/components/tenant-switcher.svelte';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { app_copy, runs_copy } from '#lib/messaging.js';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import type { Membership } from '@werkerai/domain';

	let {
		email,
		memberships,
		membership,
		can_admin,
		attention,
		decision_count,
	}: {
		email: string;
		memberships: readonly Membership[];
		membership: Membership | null;
		can_admin: boolean;
		/** Runs working now, and runs waiting for the user. */
		attention: { active: number; waiting: number };
		decision_count: number;
	} = $props();

	const sidebar = Sidebar.useSidebar();

	const groups = $derived([
		{ label: app_copy.nav_workspace, items: workspace_nav },
		{ label: app_copy.nav_account, items: account_nav(can_admin) },
	]);

	const is_active = (href: string) =>
		page.url.pathname === href ||
		page.url.pathname.startsWith(`${href}/`);

	// On mobile the sidebar is a sheet; close it after navigating.
	afterNavigate(() => {
		if (sidebar.isMobile) sidebar.setOpenMobile(false);
	});
</script>

<Sidebar.Root collapsible="icon">
	<Sidebar.Header>
		<TenantSwitcher {memberships} {membership} />
	</Sidebar.Header>
	<Sidebar.Content>
		{#each groups as group (group.label)}
			<Sidebar.Group>
				<Sidebar.GroupLabel>{group.label}</Sidebar.GroupLabel>
				<Sidebar.GroupContent>
					<Sidebar.Menu>
						{#each group.items as item (item.href)}
							{#if item.href === '/factories'}
								<FactorySidebarNav
									pathname={page.url.pathname}
									enabled={membership !== null}
								/>
							{:else}
								<Sidebar.MenuItem>
									<Sidebar.MenuButton
										isActive={is_active(item.href)}
										tooltipContent={item.title}
									>
										{#snippet child({ props })}
											<a href={item.href} {...props}>
												<item.icon />
												<span>{item.title}</span>
											</a>
										{/snippet}
									</Sidebar.MenuButton>
									{#if item.href === '/decisions' && decision_count > 0}
										<Sidebar.MenuBadge
											title={runs_copy.waiting_count(decision_count)}
										>
											{decision_count}
											<span class="sr-only">
												{runs_copy.waiting_count(decision_count)}
											</span>
										</Sidebar.MenuBadge>
									{/if}
									{#if item.href === '/runs'}
										{#if attention.waiting > 0}
											<Sidebar.MenuBadge
												class="bg-warning/15 text-warning"
												title={runs_copy.waiting_count(
													attention.waiting,
												)}
											>
												{attention.waiting}
												<span class="sr-only">
													{runs_copy.waiting_count(attention.waiting)}
												</span>
											</Sidebar.MenuBadge>
										{:else if attention.active > 0}
											<Sidebar.MenuBadge
												title={runs_copy.active_count(
													attention.active,
												)}
											>
												<span class="relative flex size-2">
													<span
														class="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-75 motion-reduce:hidden"
													></span>
													<span
														class="relative inline-flex size-2 rounded-full bg-success"
													></span>
												</span>
												<span class="sr-only">
													{runs_copy.active_count(attention.active)}
												</span>
											</Sidebar.MenuBadge>
										{/if}
									{/if}
								</Sidebar.MenuItem>
							{/if}
						{/each}
					</Sidebar.Menu>
				</Sidebar.GroupContent>
			</Sidebar.Group>
		{/each}
	</Sidebar.Content>

	<Sidebar.Footer>
		<NavUser {email} role={membership?.role ?? null} />
	</Sidebar.Footer>

	<Sidebar.Rail />
</Sidebar.Root>
