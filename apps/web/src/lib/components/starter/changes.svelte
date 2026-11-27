<!-- A diff of a starter's team, split into its room settings and each member, every part with the History view of its fields. -->
<script lang="ts">
	import MemberMark from '#lib/components/factory/member-mark.svelte';
	import VersionChanges from '#lib/components/history/version-changes.svelte';
	import type { MemberMark as Mark } from '#lib/factory/marks.js';
	import { change_groups, mark_for } from '#lib/factory/starter.js';
	import { starters_copy as copy } from '#lib/messaging.js';
	import type { VersionChange } from '@werkerai/domain';

	let {
		changes,
		marks = [],
	}: {
		changes: readonly VersionChange[];
		/** The starter's members' marks, matched to a part by name. */
		marks?: readonly Mark[];
	} = $props();

	const groups = $derived(change_groups(changes));
</script>

<div class="grid gap-4">
	{#each groups as group (group.key)}
		<section
			class="grid min-w-0 gap-2"
			aria-label={group.member ?? copy.room_part}
		>
			<h4 class="flex items-center gap-2 text-sm font-medium">
				{#if group.member !== null}
					<MemberMark member={mark_for(marks, group.member)} />
				{/if}
				<span class="min-w-0 truncate">
					{group.member ?? copy.room_part}
				</span>
			</h4>
			<!-- Each part's own label is already the heading. -->
			<VersionChanges
				changes={group.changes.map((change) => ({
					...change,
					part: null,
				}))}
			/>
		</section>
	{/each}
</div>
