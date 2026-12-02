<script lang="ts">
	import type { SandboxDraft } from '#lib/components/admin/sandbox/draft.js';
	import { sandboxes_copy } from '#lib/messaging.js';
	import {
		sandbox_api_urls,
		sandbox_networks,
	} from '@werkerai/domain';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Textarea } from '@werkerai/ui/textarea';
	import * as ToggleGroup from '@werkerai/ui/toggle-group';

	/** What a sandbox can reach, and the sites allowed through the gateway. */
	let { draft = $bindable() }: { draft: SandboxDraft } = $props();

	const adapter = $derived(draft.sandbox_adapter);

	/** A hosted provider's one address; null for the operator's host. */
	const api_url = $derived(sandbox_api_urls[adapter]);

	const daytona_limits_url =
		'https://www.daytona.io/docs/en/network-limits/';
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{sandboxes_copy.network}</Card.Title>
		<Card.Description>
			{sandboxes_copy.network_descriptions[adapter]}
			{#if adapter === 'daytona'}
				<a
					href={daytona_limits_url}
					target="_blank"
					rel="noreferrer"
					class="inline-flex items-center gap-1 underline underline-offset-4 hover:text-foreground"
				>
					{sandboxes_copy.daytona_network_limits}
					<ExternalLinkIcon class="size-3" aria-hidden="true" />
				</a>
			{/if}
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
