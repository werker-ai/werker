<script lang="ts">
	import {
		connection_status,
		connection_summary,
		status_variant,
	} from '#lib/components/admin/connection-rows.js';
	import ServiceLogo from '#lib/components/admin/service-logo.svelte';
	import type { RowAction } from '#lib/components/data-table/index.js';
	import RowMenu from '#lib/components/data-table/row-menu.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { ServiceEntry } from '#lib/connection-catalog.js';
	import {
		admin_copy,
		connection_copy,
		table_copy,
	} from '#lib/messaging.js';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlugZapIcon from '@lucide/svelte/icons/plug-zap';
	import UnplugIcon from '@lucide/svelte/icons/unplug';
	import type {
		ConnectionCheck,
		ConnectionSummary,
	} from '@werkerai/domain';

	/**
	 * One connection in the list: its status, summary, latest test
	 * result and the actions the viewer may take on it.
	 */
	let {
		connection,
		entry,
		result,
		busy,
		access,
		ontest,
		onedit,
		ondisconnect,
		onpick,
	}: {
		connection: ConnectionSummary;
		entry: ServiceEntry;
		/** The latest test result, when it was tested since the page loaded. */
		result: ConnectionCheck | undefined;
		/** The connection being tested or disconnected, in the whole list. */
		busy: { id: string; action: 'test' | 'delete' } | null;
		access: { can_update: boolean; can_delete: boolean };
		ontest: () => void;
		onedit: () => void;
		ondisconnect: () => void;
		/** A menu item was picked; the list confirms it or runs it. */
		onpick: (action: RowAction) => void;
	} = $props();

	// The button beside the menu reconnects a failed connection, so
	// testing it again moves in here.
	const test_action = $derived<RowAction[]>(
		connection.check_error
			? [
					{
						label: connection_copy.test,
						icon: PlugZapIcon,
						disabled: busy !== null,
						run: ontest,
					},
				]
			: [],
	);

	const update_actions = $derived<RowAction[]>(
		access.can_update
			? [
					...test_action,
					{
						label: connection_copy.edit,
						icon: PencilIcon,
						disabled: busy !== null,
						run: onedit,
					},
				]
			: [],
	);

	const delete_actions = $derived<RowAction[]>(
		access.can_delete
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
						run: ondisconnect,
					},
				]
			: [],
	);

	const actions = $derived<RowAction[]>([
		...update_actions,
		{
			label: admin_copy.copy_id,
			icon: CopyIcon,
			run: () => navigator.clipboard.writeText(connection.id),
		},
		...delete_actions,
	]);
</script>

<li class="flex flex-wrap items-start gap-3 p-4">
	<ServiceLogo {entry} />
	<div class="grid min-w-0 flex-1 basis-48 gap-1">
		<div class="flex flex-wrap items-center gap-2">
			<p class="truncate font-medium">
				{connection.name}
			</p>
			{#if busy?.id === connection.id}
				<span role="status" class="text-xs text-muted-foreground">
					{busy.action === 'test'
						? connection_copy.testing
						: connection_copy.disconnecting}
				</span>
			{:else}
				<Badge variant={status_variant(connection)}>
					{connection_status(connection)}
				</Badge>
			{/if}
		</div>
		<p class="text-sm wrap-break-word text-muted-foreground">
			{connection_summary(connection, entry)}
		</p>
		{#if result}
			<p
				role="status"
				aria-label={connection_copy.test}
				class={[
					'text-sm',
					result.ok ? 'text-muted-foreground' : 'text-destructive',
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
				<Button size="sm" disabled={busy !== null} onclick={onedit}>
					{connection_copy.reconnect}
				</Button>
			{:else}
				<Button
					variant="outline"
					size="sm"
					disabled={busy !== null}
					onclick={ontest}
				>
					{connection_copy.test}
				</Button>
			{/if}
		{/if}
		<RowMenu {actions} label={table_copy.more_actions} {onpick} />
	</div>
</li>
