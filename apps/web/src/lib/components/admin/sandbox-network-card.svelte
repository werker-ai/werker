<script lang="ts">
	import type { SandboxDraft } from '#lib/components/admin/sandbox-draft.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import {
		sandbox_api_urls,
		sandbox_networks,
	} from '@werkerai/domain';

	/** What a sandbox can reach, and the sites allowed through the gateway. */
	let { draft = $bindable() }: { draft: SandboxDraft } = $props();

	const adapter = $derived(draft.sandbox_adapter);

	/** A hosted provider's one address; null for the operator's host. */
	const api_url = $derived(sandbox_api_urls[adapter]);
</script>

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
