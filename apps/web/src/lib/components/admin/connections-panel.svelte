<script lang="ts">
	import ConnectionForm from '#lib/components/admin/connection-form.svelte';
	import ServiceLogo from '#lib/components/admin/service-logo.svelte';
	import ConfirmAction from '#lib/components/data-table/confirm-action.svelte';
	import type { RowAction } from '#lib/components/data-table/index.js';
	import RowMenu from '#lib/components/data-table/row-menu.svelte';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import {
		service_catalog,
		service_categories,
		service_for,
		service_matches,
		service_text,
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
	import CheckIcon from '@lucide/svelte/icons/check';
	import PlugIcon from '@lucide/svelte/icons/plug';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import SearchIcon from '@lucide/svelte/icons/search';
	import type {
		ConnectionCheck,
		ConnectionSummary,
	} from '@werkerai/domain';
	import { toast } from 'svelte-sonner';

	/**
	 * A tenant's connections above the catalogue of services it can
	 * connect. One search and category filter narrows both.
	 */
	let { connections }: { connections: readonly ConnectionSummary[] } =
		$props();

	const access = $derived(await get_connection_adapters());
	const catalog = $derived(service_catalog(access.adapters));

	let query = $state('');
	let category = $state('all');

	const in_category = (entry: ServiceEntry) =>
		category === 'all' || entry.category === category;

	const words = $derived(
		query.toLowerCase().split(/\s+/).filter(Boolean),
	);

	const rows = $derived(
		connections.map((connection) => ({
			connection,
			entry: service_for(connection, catalog),
		})),
	);

	const shown_rows = $derived(
		rows.filter(({ connection, entry }) => {
			const own =
				`${connection.name} ${connection.base_url ?? ''}`.toLowerCase();

			return (
				in_category(entry) &&
				(service_matches(entry, query) ||
					words.every((word) => own.includes(word)))
			);
		}),
	);

	const groups = $derived(
		service_categories
			.map((name) => ({
				name,
				entries: catalog.filter(
					(entry) =>
						entry.category === name &&
						in_category(entry) &&
						service_matches(entry, query),
				),
			}))
			.filter((group) => group.entries.length > 0),
	);

	const filtered = $derived(words.length > 0 || category !== 'all');

	const count = (entry: ServiceEntry) =>
		rows.filter((row) => row.entry.id === entry.id).length;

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

	function status(connection: ConnectionSummary) {
		if (connection.check_error) return connection_copy.failed;

		if (connection.checked_at) return connection_copy.connected;

		return connection_copy.unchecked;
	}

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
									disabled: busy !== null,
									run: () => test(connection),
								},
							]
						: []),
					{
						label: connection_copy.edit,
						disabled: busy !== null,
						run: () => {
							dialog = { entry, connection };
						},
					},
				]
			: []),
		{
			label: admin_copy.copy_id,
			run: () => navigator.clipboard.writeText(connection.id),
		},
		...(access.can_delete
			? [
					{
						label: connection_copy.disconnect,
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
		category = 'all';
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
	<ToggleGroup.Root
		type="single"
		variant="outline"
		size="sm"
		spacing={1}
		class="flex-wrap"
		aria-label={connection_copy.category}
		value={category}
		onValueChange={(value) => {
			// Pressing the active filter again would clear it; fall back to all.
			category = value || 'all';
		}}
	>
		<ToggleGroup.Item value="all">
			{connection_copy.all}
		</ToggleGroup.Item>
		{#each service_categories as name (name)}
			<ToggleGroup.Item value={name}>
				{connection_copy.categories[name]}
			</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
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

{#if access.can_create && groups.length > 0}
	<section class="grid gap-4" aria-labelledby="connections-available">
		<h3 id="connections-available" class="text-sm font-medium">
			{connection_copy.available_heading}
		</h3>
		{#each groups as group (group.name)}
			<div class="grid gap-2">
				<h4 class="text-xs font-medium text-muted-foreground">
					{connection_copy.categories[group.name]}
				</h4>
				<ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{#each group.entries as entry (entry.id)}
						{@const text = service_text(entry)}
						{@const connected = count(entry)}
						<li
							class="flex flex-col gap-3 rounded-xl border bg-card p-4"
						>
							<div class="flex items-center gap-3">
								<ServiceLogo {entry} />
								<div class="grid min-w-0 flex-1 gap-1">
									<p class="truncate font-medium">
										{text.name}
									</p>
									<div class="flex flex-wrap gap-1">
										{#each entry.access as kind (kind)}
											<Badge variant="outline">
												{connection_copy.access[kind]}
											</Badge>
										{/each}
										{#if connected > 0}
											<Badge variant="secondary">
												<CheckIcon aria-hidden="true" />
												{connection_copy.in_use(connected)}
											</Badge>
										{/if}
									</div>
								</div>
							</div>
							<p class="flex-1 text-sm text-muted-foreground">
								{text.description}
							</p>
							<Button
								variant="outline"
								size="sm"
								class="self-start"
								aria-label={connected > 0
									? connection_copy.connect_another_service(text.name)
									: connection_copy.connect_service(text.name)}
								onclick={() => {
									dialog = { entry };
								}}
							>
								<PlusIcon aria-hidden="true" />
								{connected > 0
									? connection_copy.connect_another
									: connection_copy.connect}
							</Button>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</section>
{/if}

{#if filtered && shown_rows.length === 0 && (groups.length === 0 || !access.can_create)}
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

<Dialog.Root
	open={dialog !== null}
	onOpenChange={(open) => {
		if (!open) dialog = null;
	}}
>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto">
		{#if dialog}
			{@const text = service_text(dialog.entry)}
			<Dialog.Header>
				<div class="flex items-center gap-3 text-start">
					<ServiceLogo entry={dialog.entry} />
					<div class="grid gap-1">
						<Dialog.Title>
							{dialog.connection
								? connection_copy.manage_service(text.name)
								: connection_copy.connect_service(text.name)}
						</Dialog.Title>
						<Dialog.Description>
							{dialog.connection
								? connection_copy.edit_description
								: text.description}
						</Dialog.Description>
					</div>
				</div>
			</Dialog.Header>
			<ul class="grid gap-1.5 rounded-lg bg-muted/50 p-3 text-sm">
				{#each dialog.entry.access as kind (kind)}
					<li class="flex gap-2">
						<CheckIcon
							class="mt-0.5 size-4 shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						{connection_copy.access_detail[kind]}
					</li>
				{/each}
			</ul>
			{#key `${dialog.entry.id}:${dialog.connection?.id ?? ''}`}
				<ConnectionForm
					entry={dialog.entry}
					connection={dialog.connection}
					onsaved={() => {
						dialog = null;
						toast.success(connection_copy.saved);
					}}
				/>
			{/key}
		{/if}
	</Dialog.Content>
</Dialog.Root>
