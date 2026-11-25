<script lang="ts">
	import { sign_out } from '#lib/auth.remote.js';
	import * as Avatar from '#lib/components/ui/avatar/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { app_copy } from '#lib/messaging.js';
	import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import SunIcon from '@lucide/svelte/icons/sun';
	import { setMode, userPrefersMode } from 'mode-watcher';

	let { email, role }: { email: string; role: string | null } =
		$props();

	const sidebar = Sidebar.useSidebar();
	const initials = $derived(email.slice(0, 2).toUpperCase());

	const theme_options = [
		{ value: 'light', label: app_copy.light, icon: SunIcon },
		{ value: 'dark', label: app_copy.dark, icon: MoonIcon },
		{ value: 'system', label: app_copy.system, icon: MonitorIcon },
	] as const;
</script>

<form id="sign-out-form" {...sign_out} hidden></form>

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
						<Avatar.Root class="size-8 rounded-lg">
							<Avatar.Fallback
								class="rounded-lg bg-sidebar-accent text-sidebar-accent-foreground"
							>
								{initials}
							</Avatar.Fallback>
						</Avatar.Root>
						<div class="grid flex-1 text-start text-sm leading-tight">
							<span class="truncate font-medium">{email}</span>
							{#if role}
								<span class="truncate text-xs text-muted-foreground">
									{role}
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
				align="end"
				sideOffset={4}
			>
				<DropdownMenu.Label class="truncate font-normal">
					{email}
				</DropdownMenu.Label>
				<DropdownMenu.Separator />
				<DropdownMenu.Item>
					{#snippet child({ props })}
						<a href="/settings" {...props}>
							<SettingsIcon />
							{app_copy.settings}
						</a>
					{/snippet}
				</DropdownMenu.Item>
				<DropdownMenu.Sub>
					<DropdownMenu.SubTrigger>
						<SunIcon />
						{app_copy.theme}
					</DropdownMenu.SubTrigger>
					<DropdownMenu.SubContent>
						<DropdownMenu.RadioGroup
							value={userPrefersMode.current}
							onValueChange={(value) =>
								setMode(value as 'light' | 'dark' | 'system')}
						>
							{#each theme_options as option (option.value)}
								<DropdownMenu.RadioItem value={option.value}>
									{option.label}
								</DropdownMenu.RadioItem>
							{/each}
						</DropdownMenu.RadioGroup>
					</DropdownMenu.SubContent>
				</DropdownMenu.Sub>
				<DropdownMenu.Separator />
				<DropdownMenu.Item>
					{#snippet child({ props })}
						<button type="submit" form="sign-out-form" {...props}>
							<LogOutIcon />
							{app_copy.sign_out}
						</button>
					{/snippet}
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</Sidebar.MenuItem>
</Sidebar.Menu>
