<!-- A diff of a starter's team: first its teams (renamed, new, removed, members moving between them) as one line each, then its room settings and each member, every part with the History view of its fields. -->
<script lang="ts">
	import MemberMark from '#lib/components/factory/member-mark.svelte';
	import VersionChanges from '#lib/components/history/version-changes.svelte';
	import type { MemberMark as Mark } from '#lib/factory/marks.js';
	import {
		change_groups,
		mark_for,
		team_lines,
		team_tone_of,
	} from '#lib/factory/starter.js';
	import {
		starters_copy as copy,
		team_board_copy,
	} from '#lib/messaging.js';
	import type { VersionChange } from '@werkerai/domain';

	let {
		changes,
		marks = [],
		teams = [],
	}: {
		changes: readonly VersionChange[];
		/** The starter's members' marks, matched to a part by name. */
		marks?: readonly Mark[];
		/** The starter's teams, for each team's colour. */
		teams?: readonly { name: string }[];
	} = $props();

	const split = $derived(team_lines(changes));
	const groups = $derived(change_groups(split.rest));
</script>

{#snippet badge(name: string)}
	{const tone = $derived(team_tone_of(teams, name))}
	<span
		class={[
			'inline-flex items-center gap-1 rounded px-1.5 text-xs font-medium',
			tone ? [tone.text, tone.bubble] : 'bg-muted',
		]}
	>
		<span
			class="size-1.5 rounded-sm bg-current"
			aria-hidden="true"
		></span>
		{name}
	</span>
{/snippet}

<div class="grid gap-4">
	{#if split.lines.length > 0}
		<section
			class="grid min-w-0 gap-2"
			aria-label={team_board_copy.teams_part}
		>
			<h4 class="text-sm font-medium">
				{team_board_copy.teams_part}
			</h4>
			<ul class="grid gap-1 text-sm">
				{#each split.lines as line, index (index)}
					<li
						class={[
							'flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-md px-2 py-1',
							line.kind === 'added' && 'bg-success/10',
							line.kind === 'removed' && 'bg-destructive/10',
							line.kind === 'moved' && 'bg-muted',
						]}
					>
						{#if line.kind === 'renamed'}
							<span aria-hidden="true">~</span>
							{@render badge(line.before)}
							{team_board_copy.renamed}
							{@render badge(line.after)}
						{:else if line.kind === 'purpose'}
							<span aria-hidden="true">~</span>
							{@render badge(line.team)}
							{team_board_copy.now_for}
							<q class="text-muted-foreground">{line.purpose}</q>
						{:else if line.kind === 'added'}
							<span aria-hidden="true">+</span>
							{team_board_copy.new_team}
							{@render badge(line.team)}
							{#if line.purpose}
								<q class="text-muted-foreground">{line.purpose}</q>
							{/if}
						{:else if line.kind === 'removed'}
							<span aria-hidden="true">−</span>
							{team_board_copy.gone_team}
							{@render badge(line.team)}
						{:else if line.kind === 'moved'}
							<span aria-hidden="true">→</span>
							<span class="font-medium">{line.member}</span>
							{team_board_copy.moves}
							{@render badge(line.before)}
							<span aria-hidden="true">→</span>
							{@render badge(line.after)}
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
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
