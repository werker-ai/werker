<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy, invite_copy } from '#lib/messaging.js';
	import {
		add_member,
		remove_member,
		set_member_role,
	} from '#lib/remote/admin.remote.js';
	import {
		get_invitations,
		send_invitation,
	} from '#lib/remote/invitations.remote.js';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import LockIcon from '@lucide/svelte/icons/lock';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import UserCogIcon from '@lucide/svelte/icons/user-cog';
	import UserMinusIcon from '@lucide/svelte/icons/user-minus';
	import type { Role, WorkspaceMember } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Dialog from '@werkerai/ui/dialog';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as Select from '@werkerai/ui/select';
	import { toast } from 'svelte-sonner';
	import PendingInvitations from './pending-invitations.svelte';

	type Props = {
		/** The workspace's members and what the viewer may do to them. */
		access: {
			members: readonly WorkspaceMember[];
			/** Roles the viewer may give, and whose holders they may change. */
			grantable: readonly Role[];
			can_add: boolean;
			can_change_role: boolean;
			can_remove: boolean;
		};
		/** The viewer's own email: nobody changes their own membership. */
		email: string;
	};

	let { access, email }: Props = $props();

	const { members, grantable, can_add, can_change_role, can_remove } =
		$derived(access);

	const date = (value: string) =>
		new Date(value).toLocaleDateString(undefined, {
			dateStyle: 'medium',
		});

	const columns: Column<WorkspaceMember>[] = [
		{
			key: 'email',
			label: admin_copy.email,
			text: (member) => member.email,
			sort: (member) => member.email,
		},
		{
			key: 'role',
			label: admin_copy.role,
			sort: (member) => member.role,
			filter: (member) => member.role,
		},
		{
			key: 'joined',
			label: admin_copy.joined,
			sort: (member) => Date.parse(member.joined_at),
			text: (member) => date(member.joined_at),
			class: 'hidden text-end sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
	];

	/** Runs a change and says how it went. */
	async function report(work: () => Promise<void>, done: string) {
		try {
			await work();
			toast.success(done);
		} catch (failure) {
			toast.error(failure_message(failure));
		}
	}

	// The server refuses the same: yourself, and roles above your own.
	const changeable = (member: WorkspaceMember) =>
		member.email !== email && grantable.includes(member.role);

	// Only someone who may change members is told why a row is locked.
	const manages = $derived(can_change_role || can_remove);

	const row_actions = (member: WorkspaceMember): RowAction[] => [
		{
			label: admin_copy.copy_email,
			icon: CopyIcon,
			run: () => navigator.clipboard.writeText(member.email),
		},
		...(can_change_role && changeable(member)
			? [
					{
						label: admin_copy.change_role,
						icon: UserCogIcon,
						items: grantable.map((role) => ({
							label: role,
							disabled: role === member.role,
							run: () =>
								report(
									() =>
										set_member_role({
											user_id: member.user_id,
											role,
										}),
									admin_copy.role_changed(member.email, role),
								),
						})),
					},
				]
			: []),
		...(can_remove && changeable(member)
			? [
					{
						label: admin_copy.remove_member,
						icon: UserMinusIcon,
						destructive: true,
						confirm: {
							title: admin_copy.remove_member_title(member.email),
							description: admin_copy.remove_member_description,
							action: admin_copy.remove,
						},
						run: () =>
							report(
								() => remove_member(member.user_id),
								admin_copy.member_removed(member.email),
							),
					},
				]
			: []),
	];

	// The lowest role that can do work, when the viewer may give it.
	const first_role = (): Role =>
		grantable.includes('member')
			? 'member'
			: (grantable.at(-1) ?? 'viewer');

	const blank = () => ({
		email: '',
		password: '',
		role: first_role(),
	});

	const invitations = $derived(await get_invitations());
	let inviting = $state(false);

	function open_add(by_email: boolean) {
		inviting = by_email;
		problem = null;
		draft = blank();
		adding = true;
	}

	let adding = $state(false);
	let draft = $state(blank());
	let problem = $state<string | null>(null);

	async function add(event: SubmitEvent) {
		event.preventDefault();
		problem = null;

		try {
			if (inviting) {
				await send_invitation({
					email: draft.email,
					role: draft.role,
				});
				toast.success(invite_copy.queued);
				adding = false;
				draft = blank();

				return;
			}

			const { user_created } = await add_member(draft);
			const added = draft.email.trim();

			toast.success(
				user_created
					? admin_copy.member_added(added)
					: admin_copy.member_added_existing(added),
			);
			adding = false;
			draft = blank();
		} catch (failure) {
			problem = failure_message(failure);
		}
	}
</script>

<div class="overflow-hidden rounded-xl border bg-card">
	<DataTable
		rows={[...members]}
		{columns}
		key={(member) => member.user_id}
		label={admin_copy.members_label}
		noun={admin_copy.members_noun}
		{row_actions}
	>
		{#snippet actions()}
			{#if can_add && grantable.length}
				{#if invitations.email_enabled}
					<Button
						size="sm"
						variant="outline"
						onclick={() => open_add(false)}
					>
						{invite_copy.manual}
					</Button>
				{/if}
				<Button
					size="sm"
					onclick={() => open_add(invitations.email_enabled)}
				>
					<PlusIcon />
					{invitations.email_enabled
						? invite_copy.invite
						: admin_copy.add_member}
				</Button>
			{/if}
		{/snippet}
		{#snippet cell(member, column)}
			{#if column === 'role'}
				<div class="flex items-center gap-1.5">
					<Badge variant="outline">{member.role}</Badge>
					{#if member.email === email}
						<Badge variant="secondary">{admin_copy.you}</Badge>
					{/if}
					{#if manages && !changeable(member)}
						<span
							class="flex items-center gap-1 text-xs text-muted-foreground"
						>
							<LockIcon class="size-3" />
							{member.email === email
								? admin_copy.member_locked_self
								: admin_copy.member_locked_above}
						</span>
					{/if}
				</div>
			{/if}
		{/snippet}
	</DataTable>
</div>

<PendingInvitations {invitations} {grantable} />

<Card.Root class="gap-3 border-dashed bg-transparent shadow-none">
	<Card.Header>
		<Card.Title class="flex items-center gap-2">
			{admin_copy.planned}
			<Badge variant="outline">
				{admin_copy.planned_list.length}
			</Badge>
		</Card.Title>
		<Card.Description>
			{admin_copy.planned_description}
		</Card.Description>
	</Card.Header>
	<Card.Content>
		<ul class="grid gap-2 text-sm">
			{#each admin_copy.planned_list as item (item.name)}
				<li class="grid gap-x-3 sm:grid-cols-[14rem_1fr]">
					<span class="font-medium">{item.name}</span>
					<span class="text-muted-foreground">{item.detail}</span>
				</li>
			{/each}
		</ul>
	</Card.Content>
</Card.Root>

<Dialog.Root bind:open={adding}>
	<Dialog.Content>
		<form class="grid gap-4" onsubmit={add}>
			<Dialog.Header>
				<Dialog.Title>
					{inviting ? invite_copy.invite : admin_copy.add_member}
				</Dialog.Title>
				<Dialog.Description>
					{inviting
						? invite_copy.description
						: admin_copy.add_member_description}
				</Dialog.Description>
			</Dialog.Header>
			<Field.Group>
				<Field.Field>
					<Field.Label for="member-email">
						{admin_copy.email}
					</Field.Label>
					<Input
						id="member-email"
						type="email"
						autocomplete="off"
						required
						bind:value={draft.email}
					/>
				</Field.Field>
				{#if !inviting}
					<Field.Field>
						<Field.Label for="member-password">
							{admin_copy.password}
						</Field.Label>
						<Input
							id="member-password"
							type="password"
							autocomplete="new-password"
							bind:value={draft.password}
						/>
						<Field.Description>
							{admin_copy.password_hint}
						</Field.Description>
					</Field.Field>
				{/if}
				<Field.Field>
					<Field.Label for="member-role">
						{admin_copy.role}
					</Field.Label>
					<Select.Root type="single" bind:value={draft.role}>
						<Select.Trigger id="member-role" class="w-full">
							{draft.role}
						</Select.Trigger>
						<Select.Content>
							{#each grantable as role (role)}
								<Select.Item value={role} label={role} />
							{/each}
						</Select.Content>
					</Select.Root>
				</Field.Field>
				{#if problem}
					<Field.Error>{problem}</Field.Error>
				{/if}
			</Field.Group>
			<Dialog.Footer>
				<Button
					type="button"
					variant="ghost"
					onclick={() => (adding = false)}
				>
					{admin_copy.cancel}
				</Button>
				<Button
					type="submit"
					disabled={
						!draft.email.trim() ||
						add_member.pending > 0 ||
						send_invitation.pending > 0
					}
				>
					{#if add_member.pending > 0}
						{admin_copy.adding}
					{:else if inviting}
						{invite_copy.invite}
					{:else}
						{admin_copy.add}
					{/if}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
