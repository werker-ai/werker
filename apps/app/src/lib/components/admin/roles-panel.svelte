<script lang="ts">
	import {
		reset_role_permissions,
		set_role_permission,
	} from '#lib/remote/admin.remote.js';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import LockIcon from '@lucide/svelte/icons/lock';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import type {
		Permission,
		Resource,
		Role,
		RolePermissions,
	} from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Table from '@werkerai/ui/table';
	import { Toggle } from '@werkerai/ui/toggle';
	import { toast } from 'svelte-sonner';

	type Props = {
		resources: readonly {
			resource: Resource;
			permissions: readonly Permission[];
		}[];
		roles: readonly RolePermissions[];
	};

	let { resources, roles }: Props = $props();

	const not_held_id = $props.id();

	const has_unheld = $derived(
		roles.some(
			(role) =>
				!role.locked &&
				role.permissions.some((entry) => !entry.editable),
		),
	);

	const busy = $derived(
		set_role_permission.pending > 0 ||
			reset_role_permissions.pending > 0,
	);

	const cell = (role: RolePermissions, permission: Permission) =>
		role.permissions.find((entry) => entry.permission === permission);

	// Something in the column that the viewer may put back.
	const resettable = (role: RolePermissions) =>
		role.permissions.some((entry) => entry.changed && entry.editable);

	const lock_reason = (role: RolePermissions) => {
		if (role.locked === 'fixed') return admin_copy.roles_locked_fixed;

		return role.locked === 'own' ? admin_copy.roles_locked_own : null;
	};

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

	async function reset(role: Role) {
		try {
			await reset_role_permissions(role);
			toast.success(admin_copy.roles_reset_done(role));
		} catch (failure) {
			toast.error(failure_message(failure));
		}
	}
</script>

<p class="text-sm text-muted-foreground">
	{admin_copy.roles_description}
</p>
{#if has_unheld}
	<p
		id={not_held_id}
		class="flex items-center gap-1 text-xs text-muted-foreground"
		transition:slide_open
	>
		<LockIcon class="size-3" aria-hidden="true" />
		{admin_copy.roles_not_held}
	</p>
{/if}
<div class="overflow-hidden rounded-xl border bg-card">
	<Table.Root>
		<Table.Header>
			<Table.Row>
				<Table.Head class="ps-4 align-top">
					<div class="py-3">{admin_copy.resource}</div>
				</Table.Head>
				{#each roles as role (role.role)}
					{const reason = $derived(lock_reason(role))}
					<Table.Head
						class="align-top {role.locked ? 'bg-muted/50' : ''}"
					>
						<div class="grid gap-1.5 py-3">
							<div class="flex flex-wrap items-center gap-1.5">
								<span class="text-foreground">{role.role}</span>
								{#if role.locked === 'own'}
									<Badge variant="secondary">{admin_copy.you}</Badge>
								{/if}
								<Badge variant={role.changed ? 'default' : 'outline'}>
									{role.changed
										? admin_copy.roles_edited
										: admin_copy.roles_built_in}
								</Badge>
							</div>
							{#if reason}
								<span
									class="flex items-center gap-1 text-xs font-normal text-muted-foreground"
								>
									<LockIcon class="size-3" />
									{reason}
								</span>
							{:else if resettable(role)}
								<Button
									variant="ghost"
									size="sm"
									class="-ms-2 h-6 justify-self-start px-2 text-xs font-normal"
									aria-label={admin_copy.roles_reset_label(role.role)}
									disabled={busy}
									onclick={() => reset(role.role)}
								>
									<RotateCcwIcon class="size-3" />
									{admin_copy.roles_reset}
								</Button>
							{/if}
						</div>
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
						<Table.Cell class={role.locked ? 'bg-muted/50' : ''}>
							<div class="flex flex-wrap gap-1">
								{#each group.permissions as permission (permission)}
									{const entry = $derived(cell(role, permission))}
									{#if entry}
										{const not_held = $derived(
											!entry.editable && !role.locked,
										)}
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
											aria-describedby={
												not_held ? not_held_id : undefined
											}
											disabled={!entry.editable || busy}
											bind:pressed={
												() => entry.allowed,
												(allowed) =>
													change(role.role, permission, allowed)
											}
										>
											{#if not_held}
												<LockIcon class="size-3" aria-hidden="true" />
											{/if}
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

<Card.Root class="gap-3">
	<Card.Header>
		<Card.Title class="flex items-center gap-2">
			{admin_copy.fixed_rules}
			<Badge variant="outline">
				<LockIcon />
				{admin_copy.fixed_rules_list.length}
			</Badge>
		</Card.Title>
		<Card.Description>
			{admin_copy.fixed_rules_description}
		</Card.Description>
	</Card.Header>
	<Card.Content>
		<ol class="grid gap-2 text-sm">
			{#each admin_copy.fixed_rules_list as rule, index (rule)}
				<li class="flex gap-3">
					<span class="w-4 text-muted-foreground tabular-nums">
						{index + 1}
					</span>
					{rule}
				</li>
			{/each}
		</ol>
	</Card.Content>
</Card.Root>
