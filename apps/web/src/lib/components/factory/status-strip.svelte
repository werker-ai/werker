<!-- What each member of a factory is doing now, what waits on the person, and what today cost. -->
<script lang="ts">
	import type { MemberMark } from '#lib/factory/marks.js';
	import {
		member_state,
		open_questions,
	} from '#lib/factory/status.js';
	import { factory_page_copy as copy } from '#lib/messaging.js';
	import { money } from '#lib/observability-format.js';
	import type { FactoryStatus } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import MemberMarkView from './member-mark.svelte';
	import MemberState from './member-state.svelte';

	let {
		marks,
		status,
	}: {
		/** The members, lead first, with their marks. */
		marks: ReadonlyMap<string, MemberMark>;
		/** Undefined until the first status arrives. */
		status: FactoryStatus | undefined;
	} = $props();

	const waiting = $derived(
		status ? open_questions(status).length : 0,
	);
</script>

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
			<span
				class="text-xs text-muted-foreground tabular-nums"
				title={status.cost_complete ? undefined : copy.cost_partial}
			>
				{copy.cost_today(money(status.cost))}{status.cost_complete
					? ''
					: '*'}
			</span>
		{/if}
	</div>
</section>
