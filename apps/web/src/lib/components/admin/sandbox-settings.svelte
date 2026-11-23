<script lang="ts">
	import {
		get_instance,
		save_instance,
		save_sandbox_key,
	} from '#lib/admin.remote.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import { sandboxes_that_fit } from '#lib/sandbox-sizing.js';
	import {
		daytona_api_url,
		type InstanceSettings,
		type InstanceSettingsView,
		type SandboxAdapterName,
	} from '@werkerai/domain';

	type Props = {
		settings: InstanceSettingsView;
	};

	let { settings }: Props = $props();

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

	const on_daytona = $derived(draft.sandbox_adapter === 'daytona');

	// Daytona has one address, so choosing it fills the host in; going
	// back to a Docker host starts from an empty one.
	function choose_adapter(adapter: SandboxAdapterName) {
		if (adapter === draft.sandbox_adapter) return;
		draft.sandbox_adapter = adapter;
		draft.sandbox_host = adapter === 'daytona' ? daytona_api_url : '';
	}

	let key = $state('');
	let key_saving = $state(false);

	async function save_key(value: string | null) {
		key_saving = true;
		problem = null;

		try {
			await save_sandbox_key(value);
			key = '';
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
		</Card.Header>
		<Card.Content class="grid gap-4">
			<Select.Root
				type="single"
				value={draft.sandbox_adapter}
				onValueChange={(value) =>
					choose_adapter(
						value === 'daytona' ? 'daytona' : 'docker-gvisor',
					)}
			>
				<Select.Trigger
					class="w-64"
					aria-label={sandboxes_copy.adapter}
				>
					{on_daytona
						? sandboxes_copy.adapter_daytona
						: sandboxes_copy.adapter_docker}
				</Select.Trigger>
				<Select.Content>
					<Select.Item
						value="docker-gvisor"
						label={sandboxes_copy.adapter_docker}
					/>
					<Select.Item
						value="daytona"
						label={sandboxes_copy.adapter_daytona}
					/>
				</Select.Content>
			</Select.Root>
			{#if on_daytona}
				<Field.Group>
					<Field.Field orientation="horizontal">
						<Switch
							id="daytona-on"
							checked={draft.sandbox_host === daytona_api_url}
							onCheckedChange={(on) =>
								(draft.sandbox_host = on ? daytona_api_url : '')}
						/>
						<Field.Content>
							<Field.Label for="daytona-on">
								{sandboxes_copy.daytona_on}
							</Field.Label>
							<Field.Description>
								{sandboxes_copy.daytona_on_hint}
							</Field.Description>
						</Field.Content>
					</Field.Field>
					<Field.Field>
						<Field.Label for="daytona-key">
							{sandboxes_copy.daytona_key}
						</Field.Label>
						<div class="flex flex-wrap items-center gap-2">
							<Input
								id="daytona-key"
								type="password"
								autocomplete="off"
								class="max-w-md font-mono"
								bind:value={key}
							/>
							<Button
								size="sm"
								disabled={key_saving || !key.trim()}
								onclick={() => save_key(key)}
							>
								{sandboxes_copy.daytona_key_save}
							</Button>
							{#if settings.sandbox_key_set}
								<Button
									variant="ghost"
									size="sm"
									disabled={key_saving}
									onclick={() => save_key(null)}
								>
									{sandboxes_copy.daytona_key_remove}
								</Button>
							{/if}
						</div>
						<Field.Description>
							{settings.sandbox_key_set
								? sandboxes_copy.daytona_key_saved
								: sandboxes_copy.daytona_key_missing}
							{sandboxes_copy.daytona_key_hint}
						</Field.Description>
					</Field.Field>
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
			{#if settings.sandbox_host}
				<p class="text-sm text-muted-foreground">
					{#if !checked_current}
						{sandboxes_copy.host_checking}
					{:else if check.error}
						<span class="text-destructive">
							{sandboxes_copy.host_failed}
							{check.error}
						</span>
					{:else if check.cpus && check.memory_mb}
						<span class="font-medium text-foreground">
							{sandboxes_copy.host_size(
								check.cpus,
								(check.memory_mb / 1024).toFixed(1),
							)}
						</span>
						{#if check.checked_at}
							· {sandboxes_copy.checked(relative(check.checked_at))}
						{/if}
					{:else if settings.sandbox_adapter === 'daytona'}
						<span class="font-medium text-foreground">
							{sandboxes_copy.daytona_ok}
						</span>
						{#if check.checked_at}
							· {sandboxes_copy.checked(relative(check.checked_at))}
						{/if}
					{/if}
				</p>
			{/if}
		</Card.Content>
	</Card.Root>

	<div class="grid gap-4 lg:grid-cols-2">
		<Card.Root>
			<Card.Header>
				<Card.Title>{sandboxes_copy.each}</Card.Title>
				<Card.Description>
					{sandboxes_copy.each_description}
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<Field.Group>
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
					<Field.Description>
						{#if on_daytona}
							{sandboxes_copy.daytona_limits}
						{:else}
							{sandboxes_copy.cpus_hint}
							{sandboxes_copy.memory_hint}
						{/if}
					</Field.Description>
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
						{#if !on_daytona}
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
				{on_daytona
					? sandboxes_copy.daytona_network_description
					: sandboxes_copy.network_description}
			</Card.Description>
		</Card.Header>
		<Card.Content>
			<Field.Group>
				<Field.Field>
					<Select.Root
						type="single"
						bind:value={draft.sandbox_network}
					>
						<Select.Trigger
							class="w-64"
							aria-label={sandboxes_copy.network}
						>
							{draft.sandbox_network === 'gateway'
								? sandboxes_copy.network_gateway
								: sandboxes_copy.network_none}
						</Select.Trigger>
						<Select.Content>
							<Select.Item
								value="none"
								label={sandboxes_copy.network_none}
							/>
							<Select.Item
								value="gateway"
								label={sandboxes_copy.network_gateway}
							/>
						</Select.Content>
					</Select.Root>
				</Field.Field>
				{#if draft.sandbox_network === 'gateway'}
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
