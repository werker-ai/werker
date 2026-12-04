<script lang="ts">
	import MembersPanel from '#lib/components/admin/members-panel.svelte';
	import MemberKeys from '#lib/components/api-keys/member-keys.svelte';
	import { get_members } from '#lib/remote/admin.remote.js';
	import { get_member_api_keys } from '#lib/remote/api-keys.remote.js';

	let { data } = $props();

	// One await for both, so neither waits for the other.
	const [members, member_keys] = $derived(
		await Promise.all([get_members(), get_member_api_keys()]),
	);
</script>

<div class="grid gap-4">
	<MembersPanel access={members} email={data.email} />
	{#if members.can_change_role}
		<MemberKeys
			keys={member_keys}
			members={members.members}
			grantable={members.grantable}
			email={data.email}
		/>
	{/if}
</div>
