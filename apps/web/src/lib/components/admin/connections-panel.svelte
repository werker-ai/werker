<script lang="ts">
	import ConnectionDialog from '#lib/components/admin/connection-dialog.svelte';
	import ConnectionRow from '#lib/components/admin/connection-row.svelte';
	import {
		category_options,
		connected_counts,
		connection_rows,
		filter_rows,
		is_filtered,
		status_options,
	} from '#lib/components/admin/connection-rows.js';
	import ServicePicker from '#lib/components/admin/service-picker.svelte';
	import ColumnFilter from '#lib/components/data-table/column-filter.svelte';
	import ConfirmAction from '#lib/components/data-table/confirm-action.svelte';
	import type { RowAction } from '#lib/components/data-table/index.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		service_catalog,
		words_filter,
		type ServiceEntry,
	} from '#lib/connection-catalog.js';
	import {
		delete_connection,
		get_connection_adapters,
		test_connection,
	} from '#lib/connections.remote.js';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy, connection_copy } from '#lib/messaging.js';
	import PlugIcon from '@lucide/svelte/icons/plug';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import SearchIcon from '@lucide/svelte/icons/search';
	import type {
		ConnectionCheck,
		ConnectionSummary,
	} from '@werkerai/domain';
	import { toast } from 'svelte-sonner';

	/**
	 * A tenant's connections, with a search and filters by category and
	 * status. Add connection opens the service catalogue as a picker.
	 */
	let { connections }: { connections: readonly ConnectionSummary[] } =
		$props();

	const access = $derived(await get_connection_adapters());
	const catalog = $derived(service_catalog(access.adapters));

	let query = $state('');
	let categories = $state<string[]>([]);
	let statuses = $state<string[]>([]);
	let picking = $state(false);

	const filters = $derived({ query, categories, statuses });
	const rows = $derived(connection_rows(connections, catalog));
	const shown_rows = $derived(filter_rows(rows, filters));
	const filtered = $derived(is_filtered(filters));
	const category_choices = $derived(category_options(rows));
	const status_choices = $derived(status_options(rows));

	/** How many connections each catalogue entry has, by entry ID. */
	const connected = $derived(connected_counts(rows));

	/** The service being connected, or the connection being edited. */
	let dialog = $state<{
		entry: ServiceEntry;
		connection?: ConnectionSummary;
	} | null>(null);

	let busy = $state<{ id: string; action: 'test' | 'delete' } | null>(
		null,
	);

	/** The latest test result per connection, until the page reloads. */
	let results = $state<Record<string, ConnectionCheck>>({});
	let problem = $state<string | null>(null);
	let confirming = $state<RowAction>();

	async function test(connection: ConnectionSummary) {
		busy = { id: connection.id, action: 'test' };
		problem = null;

		try {
			results[connection.id] = await test_connection(connection.id);
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			busy = null;
		}
	}

	async function disconnect(connection: ConnectionSummary) {
		busy = { id: connection.id, action: 'delete' };
		problem = null;

		try {
			await delete_connection(connection.id);
			toast.success(connection_copy.disconnected);
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			busy = null;
		}
	}

	const pick = (action: RowAction) => {
		if (action.confirm) confirming = action;
		else void action.run?.();
	};

	function clear_filters() {
		query = '';
		categories = [];
		statuses = [];
	}
</script>

<p class="text-sm text-muted-foreground">
	{admin_copy.connections_description}
</p>

<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
	<div class="relative w-full sm:w-72">
		<SearchIcon
			class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
			aria-hidden="true"
		/>
		<Input
			type="search"
			aria-label={connection_copy.search}
			placeholder={connection_copy.search}
			bind:value={query}
			class="h-8 pl-8"
		/>
	</div>
	{#if category_choices.length > 1}
		<ColumnFilter
			label={connection_copy.category}
			options={category_choices}
			chosen={categories}
			onchange={(chosen) => (categories = chosen)}
		/>
	{/if}
	{#if status_choices.length > 1}
		<ColumnFilter
			label={connection_copy.status}
			options={status_choices}
			chosen={statuses}
			onchange={(chosen) => (statuses = chosen)}
		/>
	{/if}
	{#if access.can_create}
		<Button
			size="sm"
			class="ms-auto"
			onclick={() => (picking = true)}
		>
			<PlusIcon aria-hidden="true" />
			{connection_copy.add}
		</Button>
	{/if}
</div>

{#if problem}
	<Alert.Root variant="destructive">
		<Alert.Description>
			{problem}
		</Alert.Description>
	</Alert.Root>
{/if}

{#if connections.length === 0 && !filtered}
	<div class="rounded-xl border bg-card">
		<Empty.Root>
			<Empty.Header>
				<Empty.Media variant="icon">
					<PlugIcon />
				</Empty.Media>
				<Empty.Description>
					{access.can_create
						? connection_copy.none_connected
						: connection_copy.none_connected_viewer}
				</Empty.Description>
			</Empty.Header>
			{#if access.can_create}
				<Empty.Content>
					<Button size="sm" onclick={() => (picking = true)}>
						<PlusIcon aria-hidden="true" />
						{connection_copy.add}
					</Button>
				</Empty.Content>
			{/if}
		</Empty.Root>
	</div>
{/if}

{#if shown_rows.length > 0}
	<section class="grid gap-3" aria-labelledby="connections-connected">
		<h3 id="connections-connected" class="text-sm font-medium">
			{connection_copy.connected_heading}
			<span class="text-muted-foreground tabular-nums">
				{shown_rows.length}
			</span>
		</h3>
		<ul
			class="divide-y overflow-hidden rounded-xl border bg-card"
			aria-label={admin_copy.connections_label}
		>
			{#each shown_rows as { connection, entry } (connection.id)}
				<ConnectionRow
					{connection}
					{entry}
					result={results[connection.id]}
					{busy}
					{access}
					ontest={() => test(connection)}
					onedit={() => {
						dialog = { entry, connection };
					}}
					ondisconnect={() => disconnect(connection)}
					onpick={pick}
				/>
			{/each}
		</ul>
	</section>
{/if}

{#if filtered && shown_rows.length === 0}
	<div class="rounded-xl border bg-card">
		<Empty.Root>
			<Empty.Header>
				<Empty.Media variant="icon">
					<SearchIcon />
				</Empty.Media>
				<Empty.Description>
					{connection_copy.no_match}
				</Empty.Description>
			</Empty.Header>
			<Empty.Content>
				<Button variant="outline" size="sm" onclick={clear_filters}>
					{connection_copy.clear_filters}
				</Button>
			</Empty.Content>
		</Empty.Root>
	</div>
{/if}

<ConfirmAction bind:confirming />

<Command.Dialog
	bind:open={picking}
	title={connection_copy.add}
	description={connection_copy.pick_description}
	filter={words_filter}
>
	<Command.Input placeholder={connection_copy.pick_placeholder} />
	<Command.List class="max-h-[60dvh]">
		<Command.Empty>{connection_copy.pick_none}</Command.Empty>
		<ServicePicker
			{catalog}
			{connected}
			onpick={(entry) => {
				picking = false;
				dialog = { entry };
			}}
		/>
	</Command.List>
</Command.Dialog>

<ConnectionDialog bind:target={dialog} />
