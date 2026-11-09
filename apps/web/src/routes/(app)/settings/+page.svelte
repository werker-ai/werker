<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import {
		app_copy,
		product,
		settings_copy,
	} from '#lib/messaging.js';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import SunIcon from '@lucide/svelte/icons/sun';
	import { setMode, userPrefersMode } from 'mode-watcher';

	let { data } = $props();

	const themes = [
		{ value: 'light', label: app_copy.light, icon: SunIcon },
		{ value: 'dark', label: app_copy.dark, icon: MoonIcon },
		{ value: 'system', label: app_copy.system, icon: MonitorIcon },
	] as const;

	function choose_theme(value: string) {
		if (value === 'light' || value === 'dark' || value === 'system')
			setMode(value);
	}
</script>

<svelte:head>
	<title>{settings_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex max-w-3xl flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={settings_copy.title}
		description={settings_copy.description}
	/>

	<Card.Root>
		<Card.Header>
			<Card.Title>{settings_copy.profile}</Card.Title>
		</Card.Header>
		<Card.Content>
			<Field.Field>
				<Field.Label for="email">{settings_copy.email}</Field.Label>
				<Input id="email" value={data.email} readonly />
			</Field.Field>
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
			<ToggleGroup.Root
				type="single"
				variant="outline"
				value={userPrefersMode.current}
				onValueChange={choose_theme}
				aria-label={app_copy.theme}
			>
				{#each themes as theme (theme.value)}
					<ToggleGroup.Item value={theme.value} class="gap-2 px-3">
						<theme.icon />
						{theme.label}
					</ToggleGroup.Item>
				{/each}
			</ToggleGroup.Root>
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
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{settings_copy.tenant}</Table.Head>
						<Table.Head>{settings_copy.role}</Table.Head>
						<Table.Head></Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.memberships as membership (membership.tenant_id)}
						<Table.Row>
							<Table.Cell class="font-medium">
								{membership.tenant_name}
							</Table.Cell>
							<Table.Cell>
								<Badge variant="outline">{membership.role}</Badge>
							</Table.Cell>
							<Table.Cell class="text-end">
								{#if membership.tenant_id === data.membership?.tenant_id}
									<Badge variant="secondary"
										>{settings_copy.active}</Badge
									>
								{/if}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
</div>
