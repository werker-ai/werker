<script lang="ts">
	import {
		checked_current,
		type SandboxDraft,
	} from '#lib/components/admin/sandbox-draft.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import { sandboxes_that_fit } from '#lib/sandbox-sizing.js';
	import {
		sandbox_api_urls,
		type InstanceSettingsView,
	} from '@werkerai/domain';

	/** How much runs at once: sandboxes, runs per worker and per tenant. */
	let {
		settings,
		draft = $bindable(),
	}: {
		settings: InstanceSettingsView;
		draft: SandboxDraft;
	} = $props();

	const adapter = $derived(draft.sandbox_adapter);

	/** A hosted provider's one address; null for the operator's host. */
	const api_url = $derived(sandbox_api_urls[adapter]);

	const fits = $derived(
		checked_current(settings)
			? sandboxes_that_fit(
					settings.host_check.memory_mb,
					draft.sandbox_memory_mb ?? 0,
				)
			: null,
	);
</script>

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
