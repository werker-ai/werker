<script lang="ts">
	import ConnectionDialog from '#lib/components/admin/connections/dialog.svelte';
	import PaletteServices from '#lib/components/admin/connections/palette-services.svelte';
	import {
		account_nav,
		admin_nav_sections,
		docs_link,
		help_nav,
		observability_sections,
		workspace_nav,
	} from '#lib/components/shell/nav-items.js';
	import {
		words_filter,
		type ServiceEntry,
	} from '#lib/connections/catalog.js';
	import {
		app_copy,
		connection_copy,
		observability_copy,
	} from '#lib/messaging.js';
	import { goto } from '$app/navigation';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import PlugIcon from '@lucide/svelte/icons/plug';
	import SparklesIcon from '@lucide/svelte/icons/sparkles';
	import SunIcon from '@lucide/svelte/icons/sun';
	import * as Command from '@werkerai/ui/command';
	import { setMode } from 'mode-watcher';

	let search = $state('');

	/** The palette's second page: the services an admin can connect. */
	let services = $state(false);

	// Typing the start of "connectors" or "connections" puts that
	// command first, so Enter opens the services instead of new work.
	const wants_services = $derived.by(() => {
		const typed = search.trim().toLowerCase();

		return (
			can_admin &&
			typed.length >= 3 &&
			connection_copy.palette_keywords.some((keyword) =>
				keyword.startsWith(typed),
			)
		);
	});

	/** The service chosen from that page, shown in the connect dialog. */
	let connecting = $state<{ entry: ServiceEntry } | null>(null);

	let {
		open = $bindable(false),
		can_admin,
		instance_admin,
	}: {
		open?: boolean;
		can_admin: boolean;
		instance_admin: boolean;
	} = $props();

	const pages = $derived([
		...workspace_nav,
		...account_nav(can_admin),
		...help_nav,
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
			services = false;
		}
	}

	// Backspace in an empty search steps back from the services page.
	function on_input_keydown(event: KeyboardEvent) {
		if (event.key === 'Backspace' && services && !search) {
			event.preventDefault();
			services = false;
		}
	}

	function sign_out() {
		open = false;
		const form = document.getElementById('sign-out-form');

		if (form instanceof HTMLFormElement) form.requestSubmit();
	}
</script>

<svelte:window onkeydown={on_keydown} />

<Command.Dialog
	bind:open={
		() => open,
		(now_open) => {
			open = now_open;
			// Reopening starts on the first page.
			if (!now_open) services = false;
		}
	}
	filter={services ? words_filter : undefined}
>
	<Command.Input
		placeholder={
			services
				? connection_copy.pick_placeholder
				: app_copy.search_placeholder
		}
		bind:value={search}
		onkeydown={on_input_keydown}
	/>
	<Command.List>
		{#if services}
			<Command.Empty>{connection_copy.pick_none}</Command.Empty>
			<svelte:boundary>
				<PaletteServices
					onpick={(entry) => {
						open = false;
						services = false;
						search = '';
						connecting = { entry };
					}}
				/>
				{#snippet pending()}
					<Command.Loading />
				{/snippet}
			</svelte:boundary>
		{:else}
			{@render commands()}
		{/if}
	</Command.List>
</Command.Dialog>

<ConnectionDialog bind:target={connecting} />

{#snippet connect()}
	<Command.Group heading={connection_copy.palette_heading}>
		<Command.Item
			value={connection_copy.palette}
			keywords={[...connection_copy.palette_keywords]}
			onSelect={() => {
				services = true;
				search = '';
			}}
		>
			<PlugIcon />
			{connection_copy.palette}
		</Command.Item>
	</Command.Group>
{/snippet}

{#snippet commands()}
	{#if wants_services}
		{@render connect()}
	{/if}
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
		<Command.LinkItem
			href={docs_link.href}
			target="_blank"
			onSelect={() => (open = false)}
		>
			<docs_link.icon />
			{docs_link.title}
		</Command.LinkItem>
	</Command.Group>
	<Command.Group heading={observability_copy.nav}>
		{#each observability_sections as section (section.href)}
			<Command.LinkItem
				href={section.href}
				value={`${observability_copy.nav} ${section.title}`}
				onSelect={() => (open = false)}
			>
				<section.icon />
				{section.title}
			</Command.LinkItem>
		{/each}
	</Command.Group>
	{#if can_admin}
		<Command.Group heading={app_copy.admin}>
			{#each
				admin_nav_sections(instance_admin) as section (section.href)
			}
				<Command.LinkItem
					href={section.href}
					value={`${app_copy.admin} ${section.title}`}
					onSelect={() => (open = false)}
				>
					<section.icon />
					{section.title}
				</Command.LinkItem>
			{/each}
		</Command.Group>
	{/if}
	{#if can_admin && !wants_services}
		<Command.Separator />
		{@render connect()}
	{/if}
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
{/snippet}
