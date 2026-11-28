<!-- What each member of a factory is doing now, what waits on the person, and what today cost. -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import type { MemberMark } from '#lib/factory/marks.js';
	import {
		member_state,
		open_questions,
		strip_rows,
		working_count,
	} from '#lib/factory/status.js';
	import { team_groups } from '#lib/factory/teams.js';
	import {
		factory_page_copy as copy,
		team_rooms_copy,
	} from '#lib/messaging.js';
	import { money } from '#lib/observability-format.js';
	import type { FactoryStatus } from '@werkerai/domain';
	import { has_teams, type TeamShape } from '@werkerai/rules';
	import { Badge } from '@werkerai/ui/badge';
	import MemberMarkView from './member-mark.svelte';
	import MemberState from './member-state.svelte';
	import StripRows from './strip-rows.svelte';

	let {
		marks,
		status,
		shape,
	}: {
		/** The members, lead first, with their marks. */
		marks: ReadonlyMap<string, MemberMark>;
		/** Undefined until the first status arrives. */
		status: FactoryStatus | undefined;
		/** The factory's teams; with two or more, one row per team. */
		shape?: TeamShape;
	} = $props();

	const waiting = $derived(
		status ? open_questions(status).length : 0,
	);

	const rows = $derived(
		shape && has_teams(shape)
			? strip_rows(team_groups(shape, team_rooms_copy.factory_row))
			: [],
	);
</script>

{#if rows.length}
	<section
		aria-label={copy.team_now}
		class="grid overflow-hidden rounded-xl border bg-card lg:grid-cols-[minmax(0,1fr)_16rem]"
	>
		<StripRows {rows} {marks} {status} />
		<div
			class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-t px-4 py-2.5 text-xs lg:border-s lg:border-t-0"
		>
			{#if status}
				<span class="font-semibold tabular-nums">
					{team_rooms_copy.working(
						working_count([...marks.keys()], status),
					)}
				</span>
			{/if}
			{@render totals()}
		</div>
	</section>
{:else}
	<section
		aria-label={copy.team_now}
		class="grid overflow-hidden rounded-xl border bg-card sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none"
	>
		{#each [...marks.values()] as member (member.agent_id)}
			<div
				class="grid min-w-0 gap-1 border-b px-4 py-2.5 text-sm last:border-b-0 sm:border-e lg:border-b-0"
			>
				<span class="flex min-w-0 items-center gap-2">
					<MemberMarkView {member} />
					<span class={['truncate font-medium', member.tone.text]}>
						{member.name}
					</span>
				</span>
				<div
					class="min-w-0 overflow-hidden text-xs text-muted-foreground"
				>
					{#if status}
						<MemberState
							state={member_state(member.agent_id, status)}
							{marks}
						/>
					{:else}
						{copy.loading_status}
					{/if}
				</div>
			</div>
		{/each}
		<div
			class="flex min-w-0 flex-wrap items-center gap-2 px-4 py-2.5 sm:col-span-2 lg:col-span-1 lg:flex-col lg:items-end lg:justify-center"
		>
			{@render totals()}
		</div>
	</section>
{/if}

{#snippet totals()}
	{#if waiting}
		<Badge
			variant="outline"
			class="border-warning text-warning"
			data-testid="waiting-count"
		>
			{copy.waiting_on_you(waiting)}
		</Badge>
	{/if}
	{#if status}
		<Hint
			class="text-xs text-muted-foreground tabular-nums"
			text={status.cost_complete ? undefined : copy.cost_partial}
		>
			{copy.cost_today(money(status.cost))}{status.cost_complete
				? ''
				: '*'}
		</Hint>
	{/if}
{/snippet}
