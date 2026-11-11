<script lang="ts">
	import {
		account_nav,
		workspace_nav,
	} from '#lib/components/nav-items.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import { app_copy } from '#lib/messaging.js';
	import { goto } from '$app/navigation';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import SparklesIcon from '@lucide/svelte/icons/sparkles';
	import SunIcon from '@lucide/svelte/icons/sun';
	import { setMode } from 'mode-watcher';

	let search = $state('');

	let {
		open = $bindable(false),
		can_admin,
	}: { open?: boolean; can_admin: boolean } = $props();

	const pages = $derived([
		...workspace_nav,
		...account_nav(can_admin),
	]);

	const themes = [
		{ value: 'light', label: app_copy.light, icon: SunIcon },
		{ value: 'dark', label: app_copy.dark, icon: MoonIcon },
		{ value: 'system', label: app_copy.system, icon: MonitorIcon },
	] as const;

	function on_keydown(event: KeyboardEvent) {
		if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			open = !open;
		}
	}

	function sign_out() {
		open = false;
		const form = document.getElementById('sign-out-form');

		if (form instanceof HTMLFormElement) form.requestSubmit();
	}
</script>

<svelte:window onkeydown={on_keydown} />

<Command.Dialog bind:open>
	<Command.Input
		placeholder={app_copy.search_placeholder}
		bind:value={search}
	/>
	<Command.List>
		{#if search.trim()}
			<!-- Always shown: anything typed can become new work. -->
			<Command.Group heading={app_copy.describe} forceMount>
				<Command.Item
					forceMount
					onSelect={() => {
						open = false;
						goto(`/new?q=${encodeURIComponent(search.trim())}`);
						search = '';
					}}
				>
					<SparklesIcon />
					<span class="truncate">{search.trim()}</span>
				</Command.Item>
			</Command.Group>
		{/if}
		<Command.Empty>{app_copy.no_results}</Command.Empty>
		<Command.Group heading={app_copy.navigate}>
			{#each pages as item (item.href)}
				<Command.LinkItem
					href={item.href}
					onSelect={() => (open = false)}
				>
					<item.icon />
					{item.title}
				</Command.LinkItem>
			{/each}
		</Command.Group>
		<Command.Separator />
		<Command.Group heading={app_copy.theme}>
			{#each themes as theme (theme.value)}
				<Command.Item
					value={`${app_copy.theme} ${theme.label}`}
					onSelect={() => {
						setMode(theme.value);
						open = false;
					}}
				>
					<theme.icon />
					{theme.label}
				</Command.Item>
			{/each}
		</Command.Group>
		<Command.Separator />
		<Command.Group heading={app_copy.account}>
			<Command.Item onSelect={sign_out}>
				<LogOutIcon />
				{app_copy.sign_out}
			</Command.Item>
		</Command.Group>
	</Command.List>
</Command.Dialog>
