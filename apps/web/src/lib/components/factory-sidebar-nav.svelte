<script lang="ts">
	import FactorySidebarItems from '#lib/components/factory-sidebar-items.svelte';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { factories_copy } from '#lib/messaging.js';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import FactoryIcon from '@lucide/svelte/icons/factory';

	let {
		pathname,
		enabled,
	}: {
		pathname: string;
		enabled: boolean;
	} = $props();

	const active = $derived(
		pathname === '/factories' || pathname.startsWith('/factories/'),
	);

	// A new factory route reveals its selection, even after a manual collapse.
	let open = $derived(
		pathname === '/factories' || pathname.startsWith('/factories/'),
	);
</script>

<Sidebar.MenuItem>
	<Collapsible.Root bind:open class="group/factories">
		<Sidebar.MenuButton
			isActive={active}
			tooltipContent={factories_copy.title}
		>
			{#snippet child({ props })}
				<a
					href="/factories"
					aria-current={pathname === '/factories'
						? 'page'
						: undefined}
					{...props}
				>
					<FactoryIcon />
					<span>{factories_copy.title}</span>
				</a>
			{/snippet}
		</Sidebar.MenuButton>
		{#if enabled}
			<Collapsible.Trigger>
				{#snippet child({ props })}
					<Sidebar.MenuAction
						{...props}
						aria-label={open
							? factories_copy.collapse_navigation
							: factories_copy.expand_navigation}
					>
						<ChevronRightIcon
							class="transition-transform duration-200 group-data-[state=open]/factories:rotate-90 motion-reduce:transition-none"
						/>
					</Sidebar.MenuAction>
				{/snippet}
			</Collapsible.Trigger>
			<!-- Keep submenu visibility independent of the mobile sheet's presence animation. -->
			<Collapsible.Content
				forceMount
				class="group-data-[collapsible=icon]:hidden data-[state=closed]:hidden"
			>
				<Sidebar.MenuSub class="mt-1">
					<svelte:boundary>
						<FactorySidebarItems {pathname} />
						{#snippet pending()}
							<Sidebar.MenuSubItem>
								<p
									role="status"
									class="px-2 py-1 text-xs text-muted-foreground"
								>
									{factories_copy.navigation_loading}
								</p>
							</Sidebar.MenuSubItem>
						{/snippet}
						{#snippet failed()}
							<Sidebar.MenuSubItem>
								<p
									role="status"
									class="px-2 py-1 text-xs text-muted-foreground"
								>
									{factories_copy.navigation_failed}
								</p>
							</Sidebar.MenuSubItem>
						{/snippet}
					</svelte:boundary>
				</Sidebar.MenuSub>
			</Collapsible.Content>
		{/if}
	</Collapsible.Root>
</Sidebar.MenuItem>
