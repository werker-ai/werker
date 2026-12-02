<script lang="ts">
	import { get_connections } from '#lib/remote/admin.remote.js';
	import ConnectionDialog from '#lib/components/admin/connections/dialog.svelte';
	import {
		service_catalog,
		service_text,
		type ServiceEntry,
	} from '#lib/connections/catalog.js';
	import { get_connection_adapters } from '#lib/remote/connections.remote.js';
	import { creation_copy } from '#lib/messaging.js';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { services, type NeedState } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';

	/**
	 * The services that would meet one need, each opening the dialog
	 * Admin connects it with. Rendered only for someone who may see the
	 * workspace's connections; the buttons only for someone who may add
	 * one.
	 */
	let { need }: { need: NeedState } = $props();

	const [access, connections] = $derived(
		await Promise.all([get_connection_adapters(), get_connections()]),
	);

	const catalog = $derived(service_catalog(access.adapters));

	const offering = new Map<string, readonly { ability: string }[]>(
		Object.entries(services).map(([id, service]) => [
			id,
			service.offers,
		]),
	);

	// Web pages and web search come from a registry service that
	// offers them; any other need names its service in plain words.
	const entries = $derived.by((): readonly ServiceEntry[] => {
		if (need.ability === 'web' || need.ability === 'web_search') {
			const connected = new Set(
				connections.map((connection) => connection.config.service),
			);

			return catalog.filter(
				(entry) =>
					entry.service !== undefined &&
					!connected.has(entry.service) &&
					offering
						.get(entry.service)
						?.some((offer) => offer.ability === need.ability),
			);
		}

		const wanted = need.service?.trim().toLowerCase();

		return need.missing === 'connection' && wanted
			? catalog.filter(
					(entry) =>
						service_text(entry).name.toLowerCase() === wanted,
				)
			: [];
	});

	let target = $state<{ entry: ServiceEntry } | null>(null);
</script>

{#if access.can_create}
	{#if entries.length > 0}
		<div class="flex flex-wrap gap-2">
			{#each entries as entry (entry.id)}
				<Button
					variant="outline"
					size="sm"
					onclick={() => {
						target = { entry };
					}}
				>
					<PlusIcon aria-hidden="true" />
					{creation_copy.connect(service_text(entry).name)}
				</Button>
			{/each}
		</div>
	{:else if need.missing === 'connection'}
		<a
			href="/admin?tab=connections"
			class="text-sm font-medium underline-offset-4 hover:underline"
		>
			{creation_copy.open_connections}
		</a>
	{/if}
	<ConnectionDialog bind:target />
{:else}
	<p class="text-xs text-muted-foreground">
		{creation_copy.ask_admin}
	</p>
{/if}
