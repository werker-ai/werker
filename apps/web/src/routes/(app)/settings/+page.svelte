<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import ThemePicker from '#lib/components/theme-picker.svelte';
	import * as Avatar from '#lib/components/ui/avatar/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { initials } from '#lib/initials.js';
	import { product, settings_copy } from '#lib/messaging.js';
	import LogOutIcon from '@lucide/svelte/icons/log-out';

	let { data } = $props();
</script>

<svelte:head>
	<title>{settings_copy.title} | {product.name}</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:p-6">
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
						{settings_copy.role_in(data.membership.tenant_name)}
					</dt>
					<dd class="text-muted-foreground">
						{data.membership.role} · {data.membership.tenant_name}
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
		<Card.Content>
			<ThemePicker />
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>{settings_copy.tenants}</Card.Title>
			<Card.Description
				>{settings_copy.tenants_description}</Card.Description
			>
		</Card.Header>
		<Card.Content>
			<ul class="divide-y rounded-lg border">
				{#each data.memberships as membership (membership.tenant_id)}
					{@const active =
						membership.tenant_id === data.membership?.tenant_id}
					<li class="flex items-center gap-3 px-4 py-3">
						<div
							class="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-medium"
						>
							{initials(membership.tenant_name)}
						</div>
						<div class="grid min-w-0 flex-1">
							<span class="truncate text-sm font-medium">
								{membership.tenant_name}
							</span>
							<span class="text-xs text-muted-foreground">
								{membership.role}
							</span>
						</div>
						{#if active}
							<Badge variant="secondary">{settings_copy.active}</Badge
							>
						{:else}
							<!-- Submits the sidebar's switch form for this tenant; a remote
							     form can only be on one element. -->
							<Button
								type="submit"
								form={`switch-tenant-${membership.tenant_id}`}
								variant="outline"
								size="sm"
							>
								{settings_copy.switch}
							</Button>
						{/if}
					</li>
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>
</div>
