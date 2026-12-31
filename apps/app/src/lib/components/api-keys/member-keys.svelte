<!-- Admin → Members: every member's API keys, to see and revoke. -->
<script lang="ts">
	import { revoke_member_api_key } from '#lib/remote/api-keys.remote.js';
	import { api_keys_copy } from '#lib/messaging.js';
	import type {
		MemberApiKey,
		Role,
		WorkspaceMember,
	} from '@werkerai/domain';
	import * as Card from '@werkerai/ui/card';
	import KeyTable from './key-table.svelte';

	type Props = {
		keys: readonly MemberApiKey[];
		members: readonly WorkspaceMember[];
		/** Roles whose holders the viewer may change. */
		grantable: readonly Role[];
		/** The viewer's own email: their own keys are in Settings. */
		email: string;
	};

	let { keys, members, grantable, email }: Props = $props();

	const roles = $derived(
		new Map(members.map((member) => [member.user_id, member.role])),
	);

	function can_revoke(key: MemberApiKey) {
		const role = roles.get(key.user_id);

		return key.email !== email && !!role && grantable.includes(role);
	}
</script>

<Card.Root class="min-w-0">
	<Card.Header>
		<Card.Title>{api_keys_copy.member_title}</Card.Title>
		<Card.Description>
			{api_keys_copy.member_description}
		</Card.Description>
	</Card.Header>
	<Card.Content>
		{#if keys.length}
			<div class="overflow-hidden rounded-lg border">
				<KeyTable
					{keys}
					label={api_keys_copy.member_table_label}
					owner={(key) => key.email}
					{can_revoke}
					revoke={(key) =>
						revoke_member_api_key({
							user_id: key.user_id,
							key_id: key.id,
						})
					}
				/>
			</div>
		{:else}
			<p class="text-sm text-muted-foreground">
				{api_keys_copy.member_empty}
			</p>
		{/if}
	</Card.Content>
</Card.Root>
