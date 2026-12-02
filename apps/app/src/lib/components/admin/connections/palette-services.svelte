<script lang="ts">
	import { get_connections } from '#lib/remote/admin.remote.js';
	import ServicePicker from '#lib/components/admin/connections/service-picker.svelte';
	import {
		service_catalog,
		service_for,
		type ServiceEntry,
	} from '#lib/connections/catalog.js';
	import { get_connection_adapters } from '#lib/remote/connections.remote.js';

	/**
	 * The service catalogue for the command palette, loaded only when
	 * the palette shows it. Empty for someone who may not add a
	 * connection.
	 */
	let { onpick }: { onpick: (entry: ServiceEntry) => void } =
		$props();

	const [access, connections] = $derived(
		await Promise.all([get_connection_adapters(), get_connections()]),
	);

	const catalog = $derived(service_catalog(access.adapters));

	const connected = $derived(
		connections.reduce<Record<string, number>>(
			(counts, connection) => {
				const { id } = service_for(connection, catalog);
				counts[id] = (counts[id] ?? 0) + 1;

				return counts;
			},
			{},
		),
	);
</script>

{#if access.can_create}
	<ServicePicker {catalog} {connected} {onpick} />
{/if}
