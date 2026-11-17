<script lang="ts">
	import {
		reset_role_permissions,
		set_role_permission,
	} from '#lib/admin.remote.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { Toggle } from '#lib/components/ui/toggle/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy } from '#lib/messaging.js';
	import type {
		Permission,
		Resource,
		Role,
		RolePermissions,
	} from '@werkerai/domain';
	import { toast } from 'svelte-sonner';

	type Props = {
		resources: readonly {
			resource: Resource;
			permissions: readonly Permission[];
		}[];
		roles: readonly RolePermissions[];
		/** The viewer's own role, to mark its column. */
		own_role: Role | undefined;
	};

	let { resources, roles, own_role }: Props = $props();

	const busy = $derived(
		set_role_permission.pending > 0 ||
			reset_role_permissions.pending > 0,
	);

	const cell = (role: RolePermissions, permission: Permission) =>
		role.permissions.find((entry) => entry.permission === permission);

	// Something the viewer may put back.
	const resettable = $derived(
		roles.some((role) =>
			role.permissions.some(
				(entry) => entry.changed && entry.editable,
			),
		),
	);

	const action_of = (permission: Permission) =>
		permission.split(':')[0];

	async function change(
		role: Role,
		permission: Permission,
		allowed: boolean,
	) {
		try {
			await set_role_permission({ role, permission, allowed });
		} catch (failure) {
			toast.error(failure_message(failure));
		}
	}

	async function reset() {
		try {
			await reset_role_permissions(undefined);
			toast.success(admin_copy.roles_reset_done);
		} catch (failure) {
			toast.error(failure_message(failure));
		}
	}
</script>

<div class="flex flex-wrap items-start justify-between gap-3">
	<div class="grid gap-1 text-sm text-muted-foreground">
		<p>{admin_copy.roles_description}</p>
		<p>{admin_copy.roles_limits}</p>
	</div>
	{#if resettable}
		<Button
			variant="outline"
			size="sm"
			disabled={busy}
			onclick={reset}
		>
			{admin_copy.roles_reset}
		</Button>
	{/if}
</div>
<div class="overflow-hidden rounded-xl border bg-card">
	<Table.Root>
		<Table.Header>
			<Table.Row>
				<Table.Head class="ps-4">{admin_copy.resource}</Table.Head>
				{#each roles as role (role.role)}
					<Table.Head
						class={role.role === own_role ? 'bg-muted/50' : ''}
					>
						{role.role}
						{#if role.role === own_role}
							<Badge variant="secondary" class="ms-1">
								{admin_copy.you}
							</Badge>
						{/if}
					</Table.Head>
				{/each}
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each resources as group (group.resource)}
				<Table.Row>
					<Table.Cell class="ps-4 font-medium">
						{group.resource}
					</Table.Cell>
					{#each roles as role (role.role)}
						<Table.Cell
							class={role.role === own_role ? 'bg-muted/50' : ''}
						>
							<div class="flex flex-wrap gap-1">
								{#each group.permissions as permission (permission)}
									{@const entry = cell(role, permission)}
									{#if entry}
										<Toggle
											variant="outline"
											size="sm"
											class="h-6 px-2 text-xs data-[state=off]:text-muted-foreground data-[state=off]:line-through data-[state=off]:opacity-60 {entry.changed
												? 'border-dashed border-foreground/60'
												: ''}"
											aria-label={admin_copy.permission_label(
												action_of(permission),
												group.resource,
												role.role,
											)}
											disabled={!entry.editable || busy}
											bind:pressed={
												() => entry.allowed,
												(allowed) =>
													change(role.role, permission, allowed)
											}
										>
											{action_of(permission)}
										</Toggle>
									{/if}
								{/each}
							</div>
						</Table.Cell>
					{/each}
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
</div>
