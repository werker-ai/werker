<script lang="ts">
	import { switch_tenant } from '#lib/auth.remote.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { app_copy, product } from '#lib/messaging.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
	import type { Membership } from '@werkerai/domain';

	let {
		memberships,
		membership,
	}: {
		memberships: readonly Membership[];
		membership: Membership | null;
	} = $props();

	const sidebar = Sidebar.useSidebar();
	const form_id = (tenant_id: string) => `switch-tenant-${tenant_id}`;
</script>

<!-- One form per tenant; the menu items submit them. -->
{#each memberships as item (item.tenant_id)}
	{@const tenant_form = switch_tenant.for(item.tenant_id)}
	<form id={form_id(item.tenant_id)} {...tenant_form} hidden>
		<input
			{...tenant_form.fields.tenant_id.as('hidden', item.tenant_id)}
		/>
	</form>
{/each}

<Sidebar.Menu>
	<Sidebar.MenuItem>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Sidebar.MenuButton
						size="lg"
						class="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
						{...props}
					>
						<div
							class="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary font-semibold text-primary-foreground"
						>
							W
						</div>
						<div class="grid flex-1 text-start text-sm leading-tight">
							<span class="truncate font-semibold"
								>{product.name}</span
							>
							{#if membership}
								<span class="truncate text-xs text-muted-foreground">
									{membership.tenant_name}
								</span>
							{/if}
						</div>
						<ChevronsUpDownIcon class="ms-auto size-4" />
					</Sidebar.MenuButton>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content
				class="w-(--bits-dropdown-menu-anchor-width) min-w-56 rounded-lg"
				side={sidebar.isMobile ? 'bottom' : 'right'}
				align="start"
				sideOffset={4}
			>
				<DropdownMenu.Label class="text-xs text-muted-foreground">
					{app_copy.tenants}
				</DropdownMenu.Label>
				{#each memberships as item (item.tenant_id)}
					{@const active = item.tenant_id === membership?.tenant_id}
					<DropdownMenu.Item disabled={active}>
						{#snippet child({ props })}
							<button
								type="submit"
								form={form_id(item.tenant_id)}
								{...props}
							>
								<span class="flex-1 truncate">{item.tenant_name}</span
								>
								<span class="text-xs text-muted-foreground">
									{item.role}
								</span>
								{#if active}<CheckIcon />{/if}
							</button>
						{/snippet}
					</DropdownMenu.Item>
				{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</Sidebar.MenuItem>
</Sidebar.Menu>
