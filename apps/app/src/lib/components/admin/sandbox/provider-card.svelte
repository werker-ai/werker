<script lang="ts">
	import {
		host_status,
		key_to_save,
		switch_adapter,
		type SandboxDraft,
	} from '#lib/components/admin/sandbox/draft.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import { relative_time } from '#lib/observability/format.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import CloudIcon from '@lucide/svelte/icons/cloud';
	import ContainerIcon from '@lucide/svelte/icons/container';
	import ServerIcon from '@lucide/svelte/icons/server';
	import {
		sandbox_adapter_names,
		sandbox_api_urls,
		type InstanceSettingsView,
		type SandboxAdapterName,
	} from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import { Switch } from '@werkerai/ui/switch';
	import * as ToggleGroup from '@werkerai/ui/toggle-group';

	/**
	 * Where sandboxes run: the provider, its address or key, and what
	 * the workers' last check of it found.
	 */
	let {
		settings,
		draft = $bindable(),
		onsave_key,
	}: {
		settings: InstanceSettingsView;
		draft: SandboxDraft;
		/** Saves or (with null) removes the key; resolves to whether it worked. */
		onsave_key: (value: string | null) => Promise<boolean>;
	} = $props();

	const icons = {
		'docker-gvisor': ServerIcon,
		daytona: CloudIcon,
		e2b: CloudIcon,
		'docker-cloud': ContainerIcon,
	} satisfies Record<SandboxAdapterName, typeof ServerIcon>;

	const check = $derived(settings.host_check);
	const adapter = $derived(draft.sandbox_adapter);
	const provider = $derived(sandboxes_copy.providers[adapter]);

	/** A hosted provider's one address; null for the operator's host. */
	const api_url = $derived(sandbox_api_urls[adapter]);

	// The saved key belongs to the saved provider, not the one picked.
	const provider_saved = $derived(
		adapter === settings.sandbox_adapter,
	);

	// So does the last check.
	const status = $derived(
		provider_saved ? host_status(settings) : null,
	);

	const status_classes = {
		off: '',
		checking: 'border-warning/60 text-warning',
		ok: 'border-success/60 text-success',
		failed: '',
	};

	let key = $state('');
	let docker_id = $state('');
	let key_saving = $state(false);

	const new_key = $derived(key_to_save(adapter, key, docker_id));

	function choose_adapter(value: string) {
		const next = switch_adapter(draft, settings, value);

		if (!next) return;

		draft = next;
		key = '';
		docker_id = '';
	}

	async function save_key(value: string | null) {
		key_saving = true;

		if (await onsave_key(value)) {
			key = '';
			docker_id = '';
		}

		key_saving = false;
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{sandboxes_copy.where}</Card.Title>
		<Card.Description>
			{sandboxes_copy.where_description}
		</Card.Description>
		<Card.Action class="flex items-center gap-2">
			{#if status === 'ok' && check.checked_at}
				<span class="text-xs text-muted-foreground">
					{sandboxes_copy.checked(relative_time(check.checked_at))}
				</span>
			{/if}
			{#if status}
				<Badge
					variant={status === 'failed' ? 'destructive' : 'outline'}
					class={status_classes[status]}
				>
					{#if status === 'ok'}<CheckIcon />{/if}
					{sandboxes_copy[`status_${status}`]}
				</Badge>
			{/if}
		</Card.Action>
	</Card.Header>
	<Card.Content class="grid gap-5">
		<ToggleGroup.Root
			type="single"
			variant="outline"
			spacing={3}
			value={adapter}
			onValueChange={choose_adapter}
			aria-label={sandboxes_copy.adapter}
			class="grid w-full items-stretch sm:grid-cols-3"
		>
			{#each sandbox_adapter_names as name (name)}
				{@const option = sandboxes_copy.providers[name]}
				{@const Icon = icons[name]}
				<ToggleGroup.Item
					value={name}
					class="h-auto w-full flex-col items-start justify-start gap-2 p-3 text-left font-normal whitespace-normal data-[state=on]:border-primary data-[state=on]:bg-primary/5"
				>
					<span class="flex w-full items-center gap-2">
						<Icon class="text-muted-foreground" />
						<span class="font-medium">{option.name}</span>
						{#if name === adapter}
							<CheckIcon class="ml-auto text-primary" />
						{/if}
					</span>
					<span class="text-xs text-muted-foreground">
						{option.summary}
					</span>
					<Badge variant="outline" class="mt-auto bg-background">
						{option.place}
					</Badge>
				</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>

		{#if api_url}
			<Field.Group>
				<Field.Field orientation="horizontal">
					<Switch
						id="sandbox-on"
						checked={draft.sandbox_host === api_url}
						onCheckedChange={(on) =>
							(draft.sandbox_host = on ? api_url : '')}
					/>
					<Field.Content>
						<Field.Label for="sandbox-on">
							{sandboxes_copy.hosted_on(provider.name)}
						</Field.Label>
						<Field.Description>
							{sandboxes_copy.hosted_on_hint(provider.company)}
						</Field.Description>
					</Field.Content>
				</Field.Field>
				{#if !provider_saved}
					<p class="text-sm text-muted-foreground">
						{sandboxes_copy.key_after_provider}
					</p>
				{:else}
					<div
						class="flex flex-wrap items-end gap-3"
						data-submit-scope
					>
						{#if adapter === 'docker-cloud'}
							<Field.Field class="w-56">
								<Field.Label for="docker-id">
									{sandboxes_copy.docker_id}
								</Field.Label>
								<Input
									id="docker-id"
									autocomplete="off"
									placeholder={sandboxes_copy.docker_id_placeholder}
									class="font-mono"
									bind:value={docker_id}
								/>
							</Field.Field>
						{/if}
						<Field.Field class="w-80 max-w-full">
							<Field.Label for="sandbox-key">
								{#if adapter === 'docker-cloud'}
									{sandboxes_copy.docker_token}
								{:else if adapter === 'e2b'}
									{sandboxes_copy.e2b_key}
								{:else}
									{sandboxes_copy.daytona_key}
								{/if}
							</Field.Label>
							<Input
								id="sandbox-key"
								type="password"
								autocomplete="off"
								class="font-mono"
								bind:value={key}
							/>
						</Field.Field>
						<Button
							size="sm"
							disabled={key_saving || !new_key}
							onclick={() => save_key(new_key)}
							data-submit
						>
							{sandboxes_copy.key_save}
						</Button>
						{#if settings.sandbox_key_set}
							<Button
								variant="ghost"
								size="sm"
								disabled={key_saving}
								onclick={() => save_key(null)}
							>
								{sandboxes_copy.key_remove}
							</Button>
						{/if}
					</div>
					<p class="text-sm text-muted-foreground">
						{settings.sandbox_key_set
							? sandboxes_copy.key_saved
							: sandboxes_copy.key_missing}
						{sandboxes_copy.key_hint}
						{#if adapter === 'docker-cloud'}
							{sandboxes_copy.docker_token_hint}
						{/if}
					</p>
				{/if}
			</Field.Group>
		{:else}
			<Field.Field>
				<Field.Label for="sandbox-host">
					{sandboxes_copy.host}
				</Field.Label>
				<Input
					id="sandbox-host"
					placeholder={sandboxes_copy.host_placeholder}
					class="font-mono"
					bind:value={draft.sandbox_host}
				/>
				<Field.Description>
					{sandboxes_copy.host_description}
				</Field.Description>
			</Field.Field>
		{/if}

		{#if status === 'failed'}
			<div transition:slide_open>
				<Alert.Root variant="destructive">
					<Alert.Title>{sandboxes_copy.status_failed}</Alert.Title>
					<Alert.Description>{check.error}</Alert.Description>
				</Alert.Root>
			</div>
		{:else if status === 'checking'}
			<p class="text-sm text-muted-foreground">
				{sandboxes_copy.status_checking_hint}
			</p>
		{:else if status === 'ok' && check.cpus && check.memory_mb}
			<p class="text-sm font-medium">
				{sandboxes_copy.host_size(
					check.cpus,
					(check.memory_mb / 1024).toFixed(1),
				)}
			</p>
		{/if}
	</Card.Content>
</Card.Root>
