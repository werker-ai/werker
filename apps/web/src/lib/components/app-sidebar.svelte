<script lang="ts">
	import {
		account_nav,
		workspace_nav,
	} from '#lib/components/nav-items.js';
	import NavUser from '#lib/components/nav-user.svelte';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { app_copy, product } from '#lib/messaging.js';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import type { Membership } from '@werkerai/domain';

	let {
		email,
		membership,
		can_admin,
	}: {
		email: string;
		membership: Membership | null;
		can_admin: boolean;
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
		<Sidebar.Menu>
			<Sidebar.MenuItem>
				<Sidebar.MenuButton size="lg">
					{#snippet child({ props })}
						<a href="/dashboard" {...props}>
							<div
								class="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary font-semibold text-primary-foreground"
							>
								W
							</div>
							<div
								class="grid flex-1 text-start text-sm leading-tight"
							>
								<span class="truncate font-semibold">
									{product.name}
								</span>
								{#if membership}
									<span
										class="truncate text-xs text-muted-foreground"
									>
										{membership.tenant_name}
									</span>
								{/if}
							</div>
						</a>
					{/snippet}
				</Sidebar.MenuButton>
			</Sidebar.MenuItem>
		</Sidebar.Menu>
	</Sidebar.Header>
	<Sidebar.Content>
		{#each groups as group (group.label)}
			<Sidebar.Group>
				<Sidebar.GroupLabel>{group.label}</Sidebar.GroupLabel>
				<Sidebar.GroupContent>
					<Sidebar.Menu>
						{#each group.items as item (item.href)}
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
	<Sidebar.Rail />
</Sidebar.Root>
