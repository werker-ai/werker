<script lang="ts">
	import {
		get_instance,
		save_instance,
		save_sandbox_key,
	} from '#lib/admin.remote.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import { sandboxes_that_fit } from '#lib/sandbox-sizing.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import CloudIcon from '@lucide/svelte/icons/cloud';
	import ContainerIcon from '@lucide/svelte/icons/container';
	import ServerIcon from '@lucide/svelte/icons/server';
	import {
		docker_cloud_size,
		docker_cloud_sizes,
		sandbox_adapter_names,
		sandbox_api_urls,
		sandbox_networks,
		type InstanceSettings,
		type InstanceSettingsView,
		type SandboxAdapterName,
	} from '@werkerai/domain';

	type Props = {
		settings: InstanceSettingsView;
	};

	let { settings }: Props = $props();

	const icons = {
		'docker-gvisor': ServerIcon,
		daytona: CloudIcon,
		'docker-cloud': ContainerIcon,
	} satisfies Record<SandboxAdapterName, typeof ServerIcon>;

	// The form as the inputs hold it: number inputs give a number, or
	// null when empty (no limit); text inputs give strings.
	// Every number input can be emptied, whatever the saved type.
	const or_empty = (value: number | null): number | null => value;

	const from_saved = (saved: InstanceSettings) => ({
		sandbox_adapter: saved.sandbox_adapter,
		sandbox_host: saved.sandbox_host ?? '',
		sandbox_image: saved.sandbox_image,
		sandbox_cpus: or_empty(saved.sandbox_cpus),
		sandbox_memory_mb: or_empty(saved.sandbox_memory_mb),
		sandbox_pids_limit: or_empty(saved.sandbox_pids_limit),
		sandbox_max_running: or_empty(saved.sandbox_max_running),
		worker_concurrency: or_empty(saved.worker_concurrency),
		default_tenant_run_limit: or_empty(
			saved.default_tenant_run_limit,
		),
		sandbox_stop_waiting: saved.sandbox_stop_waiting,
		sandbox_network: saved.sandbox_network,
		sandbox_allowed_hosts: saved.sandbox_allowed_hosts.join('\n'),
	});

	// Starts from the saved settings once; replaced only by discarding.
	// svelte-ignore state_referenced_locally
	let draft = $state(from_saved(settings));
	let problem = $state<string | null>(null);
	let saving = $state(false);

	const dirty = $derived(
		JSON.stringify(draft) !== JSON.stringify(from_saved(settings)),
	);

	const check = $derived(settings.host_check);

	// The check is of another host until workers check the new one.
	const checked_current = $derived(
		!!settings.sandbox_host && check.host === settings.sandbox_host,
	);

	const adapter = $derived(draft.sandbox_adapter);
	const provider = $derived(sandboxes_copy.providers[adapter]);

	/** A hosted provider's one address; null for the operator's host. */
	const api_url = $derived(sandbox_api_urls[adapter]);

	// The saved key belongs to the saved provider, not the one picked.
	const provider_saved = $derived(
		adapter === settings.sandbox_adapter,
	);

	/** What the status badge says about the saved provider. */
	const status = $derived.by(() => {
		if (!settings.sandbox_host) return 'off';

		if (!checked_current) return 'checking';

		return check.error ? 'failed' : 'ok';
	});

	const status_classes = {
		off: '',
		checking: 'border-warning/60 text-warning',
		ok: 'border-success/60 text-success',
		failed: '',
	};

	// A hosted provider has one address, so choosing it fills the host
	// in; going back to a Docker host starts from an empty one.
	function choose_adapter(value: string) {
		const chosen = sandbox_adapter_names.find(
			(name) => name === value,
		);

		if (!chosen || chosen === draft.sandbox_adapter) return;

		draft.sandbox_adapter = chosen;

		// Back on the saved provider, its saved address comes back too.
		draft.sandbox_host =
			chosen === settings.sandbox_adapter
				? (settings.sandbox_host ?? '')
				: (sandbox_api_urls[chosen] ?? '');

		// Hosted sandboxes start open, as their providers have them; a
		// Docker host cannot be.
		if (chosen === settings.sandbox_adapter)
			draft.sandbox_network = settings.sandbox_network;
		else if (sandbox_api_urls[chosen]) draft.sandbox_network = 'open';
		else if (draft.sandbox_network === 'open')
			draft.sandbox_network = 'none';

		// Docker sells fixed sizes: the limits become the one that fits.
		if (chosen === 'docker-cloud') choose_size(size.name);
		key = '';
		docker_id = '';
	}

	/** The Docker cloud size the CPU and memory limits come to. */
	const size = $derived(
		docker_cloud_size({
			cpus: draft.sandbox_cpus ?? null,
			memory_mb: draft.sandbox_memory_mb ?? null,
		}),
	);

	function choose_size(name: string) {
		const chosen = docker_cloud_sizes.find(
			(one) => one.name === name,
		);

		if (!chosen) return;

		draft.sandbox_cpus = chosen.cpus;
		draft.sandbox_memory_mb = chosen.memory_mb;
	}

	const size_label = (one: (typeof docker_cloud_sizes)[number]) =>
		sandboxes_copy.size_label(
			one.name,
			one.cpus,
			one.memory_mb / 1024,
		);

	let key = $state('');
	let docker_id = $state('');
	let key_saving = $state(false);

	/** Docker's key is its ID and token together; Daytona's is one key. */
	const key_to_save = $derived.by(() => {
		const secret = key.trim();

		if (!secret) return null;

		if (adapter !== 'docker-cloud') return secret;

		const id = docker_id.trim();

		return id && !id.includes(':') ? `${id}:${secret}` : null;
	});

	async function save_key(value: string | null) {
		key_saving = true;
		problem = null;

		try {
			await save_sandbox_key(value);
			key = '';
			docker_id = '';
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			key_saving = false;
		}
	}

	const fits = $derived(
		checked_current
			? sandboxes_that_fit(
					check.memory_mb,
					draft.sandbox_memory_mb ?? 0,
				)
			: null,
	);

	// An emptied number input can also hold undefined.
	const number_or_null = (value: number | null | undefined) =>
		value === null || value === undefined ? null : value;

	async function save() {
		saving = true;
		problem = null;

		try {
			await save_instance({
				worker_concurrency: draft.worker_concurrency ?? 1,
				default_tenant_run_limit: number_or_null(
					draft.default_tenant_run_limit,
				),
				sandbox_adapter: draft.sandbox_adapter,
				sandbox_host: draft.sandbox_host.trim() || null,
				sandbox_image: draft.sandbox_image,
				sandbox_memory_mb: number_or_null(draft.sandbox_memory_mb),
				sandbox_cpus: number_or_null(draft.sandbox_cpus),
				sandbox_pids_limit: number_or_null(draft.sandbox_pids_limit),
				sandbox_max_running: number_or_null(
					draft.sandbox_max_running,
				),
				sandbox_stop_waiting: draft.sandbox_stop_waiting,
				sandbox_network: draft.sandbox_network,
				sandbox_allowed_hosts:
					draft.sandbox_allowed_hosts.split('\n'),
			});
			draft = from_saved(await get_instance());
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			saving = false;
		}
	}

	const relative = (value: string) => {
		const minutes = Math.round(
			(Date.now() - Date.parse(value)) / 60_000,
		);

		return minutes < 1 ? 'just now' : `${minutes} min ago`;
	};
</script>

<!-- Settings read better at a form's width than across the page. -->
<div class="grid max-w-5xl gap-4">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<p class="max-w-2xl text-sm text-muted-foreground">
			{sandboxes_copy.description}
		</p>
		{#if dirty}
			<div class="flex items-center gap-2">
				<span class="text-xs text-muted-foreground">
					{sandboxes_copy.unsaved}
				</span>
				<Button
					variant="ghost"
					size="sm"
					onclick={() => {
						draft = from_saved(settings);
						problem = null;
					}}
				>
					{sandboxes_copy.discard}
				</Button>
				<Button size="sm" disabled={saving} onclick={save}>
					{saving ? sandboxes_copy.saving : sandboxes_copy.save}
				</Button>
			</div>
		{/if}
	</div>

	{#if problem}
		<Alert.Root variant="destructive">
			<Alert.Description>{problem}</Alert.Description>
		</Alert.Root>
	{/if}

	<Card.Root>
		<Card.Header>
			<Card.Title>{sandboxes_copy.where}</Card.Title>
			<Card.Description>
				{sandboxes_copy.where_description}
			</Card.Description>
			<Card.Action class="flex items-center gap-2">
				{#if status === 'ok' && check.checked_at}
					<span class="text-xs text-muted-foreground">
						{sandboxes_copy.checked(relative(check.checked_at))}
					</span>
				{/if}
				<Badge
					variant={status === 'failed' ? 'destructive' : 'outline'}
					class={status_classes[status]}
				>
					{#if status === 'ok'}<CheckIcon />{/if}
					{sandboxes_copy[`status_${status}`]}
				</Badge>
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
						<div class="flex flex-wrap items-end gap-3">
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
									{adapter === 'docker-cloud'
										? sandboxes_copy.docker_token
										: sandboxes_copy.daytona_key}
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
								disabled={key_saving || !key_to_save}
								onclick={() => save_key(key_to_save)}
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
				<Alert.Root variant="destructive">
					<Alert.Title>{sandboxes_copy.status_failed}</Alert.Title>
					<Alert.Description>{check.error}</Alert.Description>
				</Alert.Root>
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

	<div class="grid gap-4 lg:grid-cols-2">
		<Card.Root>
			<Card.Header>
				<Card.Title>{sandboxes_copy.each}</Card.Title>
				<Card.Description>
					{adapter === 'docker-cloud'
						? sandboxes_copy.each_description_docker
						: sandboxes_copy.each_description}
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<Field.Group>
					{#if adapter === 'docker-cloud'}
						<Field.Field>
							<Field.Label for="sandbox-size">
								{sandboxes_copy.size}
							</Field.Label>
							<Select.Root
								type="single"
								value={size.name}
								onValueChange={choose_size}
							>
								<Select.Trigger id="sandbox-size" class="w-72">
									{size_label(size)}
								</Select.Trigger>
								<Select.Content>
									{#each docker_cloud_sizes as one (one.name)}
										<Select.Item
											value={one.name}
											label={size_label(one)}
										/>
									{/each}
								</Select.Content>
							</Select.Root>
						</Field.Field>
					{:else}
						<div class="grid gap-4 sm:grid-cols-3">
							<Field.Field>
								<Field.Label for="sandbox-cpus">
									{sandboxes_copy.cpus}
								</Field.Label>
								<Input
									id="sandbox-cpus"
									type="number"
									min="0.1"
									step="0.5"
									placeholder={sandboxes_copy.no_limit}
									bind:value={draft.sandbox_cpus}
								/>
							</Field.Field>
							<Field.Field>
								<Field.Label for="sandbox-memory">
									{sandboxes_copy.memory}
								</Field.Label>
								<Input
									id="sandbox-memory"
									type="number"
									min="64"
									step="64"
									placeholder={sandboxes_copy.no_limit}
									bind:value={draft.sandbox_memory_mb}
								/>
							</Field.Field>
							<Field.Field>
								<Field.Label for="sandbox-pids">
									{sandboxes_copy.processes}
								</Field.Label>
								<Input
									id="sandbox-pids"
									type="number"
									min="1"
									placeholder={sandboxes_copy.no_limit}
									bind:value={draft.sandbox_pids_limit}
								/>
							</Field.Field>
						</div>
					{/if}
					<ul
						class="list-disc space-y-1 pl-4 text-sm text-muted-foreground"
					>
						{#each sandboxes_copy.notes[adapter] as note (note)}
							<li>{note}</li>
						{/each}
					</ul>
					<Field.Field>
						<Field.Label for="sandbox-image">
							{sandboxes_copy.image}
						</Field.Label>
						<Input
							id="sandbox-image"
							class="font-mono"
							bind:value={draft.sandbox_image}
						/>
						<Field.Description>
							{sandboxes_copy.image_hint}
						</Field.Description>
					</Field.Field>
				</Field.Group>
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>{sandboxes_copy.at_once}</Card.Title>
				<Card.Description>
					{sandboxes_copy.at_once_description}
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<Field.Group>
					<Field.Field>
						<Field.Label for="sandbox-max">
							{sandboxes_copy.max_sandboxes}
						</Field.Label>
						<Input
							id="sandbox-max"
							type="number"
							min="1"
							placeholder={sandboxes_copy.no_limit}
							bind:value={draft.sandbox_max_running}
						/>
						{#if adapter === 'docker-cloud'}
							<Field.Description>
								{sandboxes_copy.docker_at_once}
							</Field.Description>
						{:else if !api_url}
							<Field.Description>
								{fits === null
									? sandboxes_copy.fits_unknown
									: sandboxes_copy.fits(fits)}
							</Field.Description>
						{/if}
					</Field.Field>
					<div class="grid gap-4 sm:grid-cols-2">
						<Field.Field>
							<Field.Label for="runs-per-worker">
								{sandboxes_copy.runs_per_worker}
							</Field.Label>
							<Input
								id="runs-per-worker"
								type="number"
								min="1"
								bind:value={draft.worker_concurrency}
							/>
							<Field.Description>
								{sandboxes_copy.runs_per_worker_hint}
							</Field.Description>
						</Field.Field>
						<Field.Field>
							<Field.Label for="runs-per-tenant">
								{sandboxes_copy.runs_per_tenant}
							</Field.Label>
							<Input
								id="runs-per-tenant"
								type="number"
								min="1"
								placeholder={sandboxes_copy.no_limit}
								bind:value={draft.default_tenant_run_limit}
							/>
							<Field.Description>
								{sandboxes_copy.runs_per_tenant_hint}
							</Field.Description>
						</Field.Field>
					</div>
					<Field.Field orientation="horizontal">
						<Switch
							id="stop-waiting"
							bind:checked={draft.sandbox_stop_waiting}
						/>
						<Field.Content>
							<Field.Label for="stop-waiting">
								{sandboxes_copy.stop_waiting}
							</Field.Label>
							<Field.Description>
								{sandboxes_copy.stop_waiting_hint}
							</Field.Description>
						</Field.Content>
					</Field.Field>
				</Field.Group>
			</Card.Content>
		</Card.Root>
	</div>

	<Card.Root>
		<Card.Header>
			<Card.Title>{sandboxes_copy.network}</Card.Title>
			<Card.Description>
				{sandboxes_copy.network_descriptions[adapter]}
			</Card.Description>
		</Card.Header>
		<Card.Content>
			<Field.Group>
				<Field.Field>
					<ToggleGroup.Root
						type="single"
						variant="outline"
						value={draft.sandbox_network}
						onValueChange={(value) => {
							const chosen = sandbox_networks.find(
								(network) => network === value,
							);

							if (chosen) draft.sandbox_network = chosen;
						}}
						aria-label={sandboxes_copy.network}
					>
						{#if api_url}
							<ToggleGroup.Item value="open">
								{sandboxes_copy.network_open}
							</ToggleGroup.Item>
						{/if}
						<ToggleGroup.Item value="none">
							{sandboxes_copy.network_none}
						</ToggleGroup.Item>
						<ToggleGroup.Item value="gateway">
							{sandboxes_copy.network_gateway}
						</ToggleGroup.Item>
					</ToggleGroup.Root>
					{#if draft.sandbox_network === 'open'}
						<Field.Description>
							{sandboxes_copy.network_open_hints[adapter]}
						</Field.Description>
					{/if}
				</Field.Field>
				{#if draft.sandbox_network === 'gateway'}
					{#if adapter === 'docker-cloud'}
						<Alert.Root>
							<Alert.Title>
								{sandboxes_copy.docker_allowlist_title}
							</Alert.Title>
							<Alert.Description>
								<p>{sandboxes_copy.docker_allowlist}</p>
								<code class="rounded bg-muted px-1.5 py-0.5 text-xs">
									{sandboxes_copy.docker_allowlist_command}
								</code>
							</Alert.Description>
						</Alert.Root>
					{/if}
					<Field.Field>
						<Field.Label for="allowed-hosts">
							{sandboxes_copy.allowed}
						</Field.Label>
						<Textarea
							id="allowed-hosts"
							rows={4}
							class="font-mono"
							bind:value={draft.sandbox_allowed_hosts}
						/>
						<Field.Description>
							{sandboxes_copy.allowed_hint}
						</Field.Description>
					</Field.Field>
				{/if}
			</Field.Group>
		</Card.Content>
	</Card.Root>
</div>
