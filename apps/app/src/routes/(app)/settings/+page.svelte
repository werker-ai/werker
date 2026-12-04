<script lang="ts">
	import OwnKeys from '#lib/components/api-keys/own-keys.svelte';
	import RunPreferencesCard from '#lib/components/composer/run-preferences.svelte';
	import PageFrame from '#lib/components/page/frame.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import ThemePicker from '#lib/components/theme-picker.svelte';
	import { initials } from '#lib/initials.js';
	import { product, settings_copy } from '#lib/messaging.js';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import * as Avatar from '@werkerai/ui/avatar';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';

	let { data } = $props();
</script>

<svelte:head>
	<title>{settings_copy.title} | {product.name}</title>
</svelte:head>

<PageFrame>
	<PageHeader
		title={settings_copy.title}
		description={settings_copy.description}
	/>

	<Card.Root>
		<Card.Header>
			<Card.Title>{settings_copy.profile}</Card.Title>
			<Card.Description
				>{settings_copy.profile_description}</Card.Description
			>
		</Card.Header>
		<Card.Content class="flex flex-wrap items-center gap-4">
			<Avatar.Root class="size-12 rounded-lg">
				<Avatar.Fallback class="rounded-lg text-base"
					>{initials(data.email)}</Avatar.Fallback
				>
			</Avatar.Root>
			<dl class="grid min-w-0 flex-1 gap-1 text-sm">
				<dt class="sr-only">{settings_copy.email}</dt>
				<dd class="truncate font-medium">{data.email}</dd>
				{#if data.membership}
					<dt class="sr-only">
						{settings_copy.role_in(data.membership.workspace_name)}
					</dt>
					<dd class="text-muted-foreground">
						{data.membership.role} · {data.membership.workspace_name}
					</dd>
				{/if}
			</dl>
			<!-- Submits the user menu's sign-out form; a remote form can
			     only be on one element. -->
			<Button
				type="submit"
				form="sign-out-form"
				variant="outline"
				size="sm"
			>
				<LogOutIcon />
				{settings_copy.sign_out}
			</Button>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>{settings_copy.appearance}</Card.Title>
			<Card.Description>
				{settings_copy.appearance_description}
			</Card.Description>
		</Card.Header>
		<Card.Content class="max-w-3xl">
			<ThemePicker />
		</Card.Content>
	</Card.Root>

	{#if data.membership && data.run_permissions.run_workflow}
		<RunPreferencesCard
			preferences={data.membership.run_preferences}
		/>
	{/if}

	{#if data.membership}
		<OwnKeys />
	{/if}
</PageFrame>
