<!-- The status strip of a factory with several teams: one row per team, and the factory lead's. -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { team_tone, type MemberMark } from '#lib/factory/marks.js';
	import {
		busy_members,
		member_state,
		state_dot,
		type StripRow,
	} from '#lib/factory/status.js';
	import {
		factory_page_copy,
		team_rooms_copy,
	} from '#lib/messaging.js';
	import type { FactoryStatus } from '@werkerai/domain';
	import MemberMarkView from '../member-mark.svelte';
	import MemberState from '../member-state.svelte';

	let {
		rows,
		marks,
		status,
	}: {
		/** The factory lead's row first, then each team's in order. */
		rows: readonly StripRow[];
		marks: ReadonlyMap<string, MemberMark>;
		status: FactoryStatus | undefined;
	} = $props();

	// The factory lead's row has no team, so no colour; the teams count from it.
	const tone_of = (index: number, row: StripRow) =>
		row.team_id === null
			? undefined
			: team_tone(index - Number(rows[0]?.team_id === null));
</script>

<ul class="grid min-w-0 divide-y">
	{#each rows as row, index (row.team_id ?? 'factory')}
		<li
			class="grid min-w-0 gap-1.5 px-4 py-2.5 text-sm"
			data-testid="strip-row"
		>
			<span class="grid min-w-0">
				<span
					class={['truncate font-medium', tone_of(index, row)?.text]}
				>
					{row.team_id === null
						? team_rooms_copy.factory_row
						: row.name}
				</span>
				<span class="truncate text-xs text-muted-foreground">
					{row.lead}
				</span>
			</span>
			<span
				class="flex items-center gap-1.5"
				role="list"
				aria-label={team_rooms_copy.members_of(row.name)}
			>
				{#each row.members as agent_id, place (agent_id)}
					{const member = $derived(marks.get(agent_id))}
					{const state = $derived(
						status ? member_state(agent_id, status).kind : undefined,
					)}
					{#if place === 1}
						<span
							aria-hidden="true"
							class="mx-0.5 h-4 w-px bg-border"
						></span>
					{/if}
					<span role="listitem" class="relative">
						<Hint
							text={
								state && member
									? `${member.name} · ${team_rooms_copy.state[state]}`
									: member?.name
							}
						>
							<MemberMarkView {member} />
							{#if state}
								<span
									aria-hidden="true"
									class={[
										'absolute -inset-e-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-card',
										state_dot[state],
									]}
								></span>
							{/if}
							<span class="sr-only">{member?.name}</span>
						</Hint>
					</span>
				{/each}
			</span>
			<span
				class="grid min-w-0 gap-0.5 text-xs text-muted-foreground"
			>
				{#if status}
					{#each
						busy_members(row.members, status) as agent_id (agent_id)
					}
						<span class="flex min-w-0 items-center gap-1.5">
							<b class="shrink-0 font-semibold text-foreground">
								{marks.get(agent_id)?.mark}
							</b>
							<span class="min-w-0 overflow-hidden">
								<MemberState
									state={member_state(agent_id, status)}
									{marks}
								/>
							</span>
						</span>
					{/each}
				{:else}
					{factory_page_copy.loading_status}
				{/if}
			</span>
		</li>
	{/each}
</ul>
