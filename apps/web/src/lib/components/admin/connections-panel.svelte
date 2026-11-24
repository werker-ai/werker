<script lang="ts">
	import ConnectionDialog from '#lib/components/admin/connection-dialog.svelte';
	import ServiceLogo from '#lib/components/admin/service-logo.svelte';
	import ServicePicker from '#lib/components/admin/service-picker.svelte';
	import ColumnFilter from '#lib/components/data-table/column-filter.svelte';
	import ConfirmAction from '#lib/components/data-table/confirm-action.svelte';
	import type { RowAction } from '#lib/components/data-table/index.js';
	import RowMenu from '#lib/components/data-table/row-menu.svelte';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		service_catalog,
		service_categories,
		service_for,
		service_text,
		words_filter,
		type ServiceEntry,
	} from '#lib/connection-catalog.js';
	import {
		delete_connection,
		get_connection_adapters,
		test_connection,
	} from '#lib/connections.remote.js';
	import { failure_message } from '#lib/failure-message.js';
	import {
		admin_copy,
		connection_copy,
		table_copy,
	} from '#lib/messaging.js';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlugIcon from '@lucide/svelte/icons/plug';
	import PlugZapIcon from '@lucide/svelte/icons/plug-zap';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import SearchIcon from '@lucide/svelte/icons/search';
	import UnplugIcon from '@lucide/svelte/icons/unplug';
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

	function status(connection: ConnectionSummary) {
		if (connection.check_error) return connection_copy.failed;

		if (connection.checked_at) return connection_copy.connected;

		return connection_copy.unchecked;
	}

	const words = $derived(
		query.toLowerCase().split(/\s+/).filter(Boolean),
	);

	const rows = $derived(
		connections.map((connection) => {
			const entry = service_for(connection, catalog);

			return {
				connection,
				entry,
				category: connection_copy.categories[entry.category],
				status: status(connection),
			};
		}),
	);

	const shown_rows = $derived(
		rows.filter((row) => {
			const text = service_text(row.entry);

			const haystack = [
				row.connection.name,
				row.connection.base_url ?? '',
				text.name,
				text.description,
				row.category,
				row.status,
			]
				.join(' ')
				.toLowerCase();

			return (
				(categories.length === 0 ||
					categories.includes(row.category)) &&
				(statuses.length === 0 || statuses.includes(row.status)) &&
				words.every((word) => haystack.includes(word))
			);
		}),
	);

	/** Each value some connection has, in the given order, with its count. */
	const options = (
		values: readonly string[],
		order: readonly string[],
	) =>
		order.flatMap((value) => {
			const count = values.filter((other) => other === value).length;

			return count > 0 ? [{ value, count }] : [];
		});

	const category_options = $derived(
		options(
			rows.map((row) => row.category),
			service_categories.map(
				(name) => connection_copy.categories[name],
			),
		),
	);

	const status_options = $derived(
		options(
			rows.map((row) => row.status),
			[
				connection_copy.failed,
				connection_copy.unchecked,
				connection_copy.connected,
			],
		),
	);

	const filtered = $derived(
		words.length > 0 || categories.length > 0 || statuses.length > 0,
	);

	/** How many connections each catalogue entry has, by entry ID. */
	const connected = $derived(
		rows.reduce<Record<string, number>>((counts, row) => {
			counts[row.entry.id] = (counts[row.entry.id] ?? 0) + 1;

			return counts;
		}, {}),
	);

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

	function status_variant(
		connection: ConnectionSummary,
	): 'destructive' | 'secondary' | 'outline' {
		if (connection.check_error) return 'destructive';

		if (connection.checked_at) return 'secondary';

		return 'outline';
	}

	const date = (value: string) =>
		new Date(value).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});

	/** The service, what the connection reaches and when it was last tested. */
	function summary(
		connection: ConnectionSummary,
		entry: ServiceEntry,
	) {
		const name = service_text(entry).name;
		const repositories = connection.config.repositories ?? [];
		let scope: string | null = null;

		if (entry.adapter === 'github') {
			scope = repositories.length
				? connection_copy.repository_count(repositories.length)
				: connection_copy.all_repositories;
		} else if (!entry.preset && connection.base_url) {
			scope = connection.base_url;
		}

		return [
			name === connection.name ? null : name,
			scope,
			connection.checked_at
				? `${connection_copy.checked} ${date(connection.checked_at)}`
				: null,
		]
			.filter(Boolean)
			.join(' · ');
	}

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

	const menu = (
		connection: ConnectionSummary,
		entry: ServiceEntry,
	): RowAction[] => [
		...(access.can_update
			? [
					// The button beside the menu reconnects a failed connection,
					// so testing it again moves in here.
					...(connection.check_error
						? [
								{
									label: connection_copy.test,
									icon: PlugZapIcon,
									disabled: busy !== null,
									run: () => test(connection),
								},
							]
						: []),
					{
						label: connection_copy.edit,
						icon: PencilIcon,
						disabled: busy !== null,
						run: () => {
							dialog = { entry, connection };
						},
					},
				]
			: []),
		{
			label: admin_copy.copy_id,
			icon: CopyIcon,
			run: () => navigator.clipboard.writeText(connection.id),
		},
		...(access.can_delete
			? [
					{
						label: connection_copy.disconnect,
						icon: UnplugIcon,
						disabled: busy !== null,
						destructive: true,
						confirm: {
							title: connection_copy.disconnect_title(
								connection.name,
							),
							description: connection_copy.disconnect_description,
							action: connection_copy.disconnect,
						},
						run: () => disconnect(connection),
					},
				]
			: []),
	];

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
	{#if category_options.length > 1}
		<ColumnFilter
			label={connection_copy.category}
			options={category_options}
			chosen={categories}
			onchange={(chosen) => (categories = chosen)}
		/>
	{/if}
	{#if status_options.length > 1}
		<ColumnFilter
			label={connection_copy.status}
			options={status_options}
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
				{@const result = results[connection.id]}
				<li class="flex flex-wrap items-start gap-3 p-4">
					<ServiceLogo {entry} />
					<div class="grid min-w-0 flex-1 basis-48 gap-1">
						<div class="flex flex-wrap items-center gap-2">
							<p class="truncate font-medium">
								{connection.name}
							</p>
							{#if busy?.id === connection.id}
								<span
									role="status"
									class="text-xs text-muted-foreground"
								>
									{busy.action === 'test'
										? connection_copy.testing
										: connection_copy.disconnecting}
								</span>
							{:else}
								<Badge variant={status_variant(connection)}>
									{status(connection)}
								</Badge>
							{/if}
						</div>
						<p class="text-sm wrap-break-word text-muted-foreground">
							{summary(connection, entry)}
						</p>
						{#if result}
							<p
								role="status"
								aria-label={connection_copy.test}
								class={[
									'text-sm',
									result.ok
										? 'text-muted-foreground'
										: 'text-destructive',
								]}
							>
								{result.message}
							</p>
							{#if result.details?.length}
								<ul
									class="list-inside list-disc text-xs text-muted-foreground"
									aria-label={connection_copy.test_details}
								>
									{#each result.details as detail, index (index)}
										<li>
											{detail}
										</li>
									{/each}
								</ul>
							{/if}
						{:else if connection.check_error}
							<p class="text-sm text-destructive">
								{connection.check_error}
							</p>
						{/if}
						{#if connection.capabilities.length > 0}
							<div class="flex flex-wrap gap-1 pt-1">
								{#each connection.capabilities as capability (capability)}
									<Badge variant="secondary" class="font-mono">
										{capability}
									</Badge>
								{/each}
							</div>
						{/if}
					</div>
					<div class="ms-auto flex items-center gap-1">
						{#if access.can_update}
							{#if connection.check_error}
								<Button
									size="sm"
									disabled={busy !== null}
									onclick={() => {
										dialog = { entry, connection };
									}}
								>
									{connection_copy.reconnect}
								</Button>
							{:else}
								<Button
									variant="outline"
									size="sm"
									disabled={busy !== null}
									onclick={() => test(connection)}
								>
									{connection_copy.test}
								</Button>
							{/if}
						{/if}
						<RowMenu
							actions={menu(connection, entry)}
							label={table_copy.more_actions}
							onpick={pick}
						/>
					</div>
				</li>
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
