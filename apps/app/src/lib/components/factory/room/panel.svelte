<!-- A room's side panel: each member's state, what waits on the person, the project, and this conversation's facts and /stop. -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import type { MemberMark } from '#lib/factory/marks.js';
	import {
		at_time,
		member_state,
		open_questions,
		short,
	} from '#lib/factory/status.js';
	import { failure_message } from '#lib/failure-message.js';
	import {
		factory_page_copy,
		room_copy,
		room_menu_copy,
		team_rooms_copy,
	} from '#lib/messaging.js';
	import { money } from '#lib/observability/format.js';
	import SquareIcon from '@lucide/svelte/icons/square';
	import type { FactoryStatus } from '@werkerai/domain';
	import { type TeamMention } from '@werkerai/rules';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import MemberMarkView from '../member-mark.svelte';
	import MemberState from '../member-state.svelte';
	import ProjectCard from '../project-card.svelte';

	let {
		factory_id,
		thread_id,
		marks,
		status,
		room,
		can_run,
		stop,
		members,
		heading,
		others = [],
		factory_lead,
	}: {
		factory_id: string;
		thread_id: string;
		marks: ReadonlyMap<string, MemberMark>;
		status: FactoryStatus | undefined;
		/** This conversation: its turns, what it cost and when it began. */
		room: { turns: number; cost: number; started_at: string };
		can_run: boolean;
		/** Stops the room's work; undefined for a role that may not. */
		stop?: () => Promise<{ here: number; elsewhere: number }>;
		/** The room's members (agent IDs); every member when absent. */
		members?: readonly string[];
		/** What the room's members are, with teams: "Frontend team". */
		heading?: string;
		/** The other teams, addressed through their leads. */
		others?: readonly TeamMention[];
		/** The factory lead's agent ID, for `@factory`, with teams. */
		factory_lead?: string;
	} = $props();

	const shown = $derived(
		members
			? members.flatMap((agent_id) => marks.get(agent_id) ?? [])
			: [...marks.values()],
	);

	// `@factory` is for rooms the factory lead is not a member of.
	const reach = $derived([
		...others.flatMap((team) =>
			team.lead_agent_id
				? [{ handle: team.handle, agent_id: team.lead_agent_id }]
				: [],
		),
		...(factory_lead && !members?.includes(factory_lead)
			? [{ handle: 'factory', agent_id: factory_lead }]
			: []),
	]);

	const questions = $derived(status ? open_questions(status) : []);

	let stopping = $state(false);
	let said = $state('');

	async function stop_room() {
		if (!stop) return;
		stopping = true;
		said = '';

		try {
			const stopped = await stop();

			said = room_menu_copy.stopped(stopped.here, stopped.elsewhere);
		} catch (cause) {
			said = failure_message(cause);
		} finally {
			stopping = false;
		}
	}

	const label = 'text-xs font-semibold text-muted-foreground';
</script>

<aside
	aria-label={room_copy.panel}
	class="grid min-w-0 content-start gap-6 rounded-xl border bg-card p-4 text-sm"
>
	<section class="grid gap-2">
		<div class="flex items-baseline justify-between gap-2">
			<h2 class={label}>{heading ?? room_copy.team}</h2>
			{#if heading}
				<span class="text-xs text-muted-foreground">
					{team_rooms_copy.member_count(shown.length)}
				</span>
			{/if}
		</div>
		<ul class="grid gap-2.5">
			{#each shown as member (member.agent_id)}
				<li
					class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5"
				>
					<span class="row-span-2"><MemberMarkView {member} /></span>
					<span class={['truncate font-medium', member.tone.text]}>
						{member.name}
					</span>
					<span
						class="block min-w-0 overflow-hidden text-xs text-muted-foreground"
					>
						{#if status}
							<MemberState
								state={member_state(member.agent_id, status)}
								{marks}
							/>
						{:else}
							{factory_page_copy.loading_status}
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	</section>

	{#if reach.length}
		<section class="grid gap-2">
			<h2 class={label}>{team_rooms_copy.other_teams}</h2>
			<ul class="flex flex-wrap gap-1.5">
				{#each reach as entry (entry.handle)}
					{const member = $derived(marks.get(entry.agent_id))}
					<li>
						<Hint text={member?.name}>
							{#snippet child(props)}
								<Badge
									{...props}
									tabindex={member?.name ? 0 : undefined}
									variant="outline"
									class={['gap-1.5 ps-1', member?.tone.text]}
								>
									<MemberMarkView {member} size="sm" />@{entry.handle}
								</Badge>
							{/snippet}
						</Hint>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section class="grid gap-2">
		<h2 class={[label, questions.length && 'text-warning']}>
			{factory_page_copy.questions}
		</h2>
		{#each questions as question (question.run_id)}
			<p class="flex min-w-0 items-start justify-between gap-2">
				<span class="min-w-0 wrap-anywhere">
					{short(question.needs ?? '', 120)}
					<span class="text-muted-foreground">
						· {marks.get(question.agent_id)?.mark}
					</span>
				</span>
				<Button
					variant="outline"
					size="sm"
					href={
						question.thread_id === thread_id
							? `#answer-${question.run_id}`
							: `/factories/${factory_id}/threads/${question.thread_id}`
					}
				>
					{room_copy.answer_here}
				</Button>
			</p>
		{:else}
			<p class="text-muted-foreground">{room_copy.nothing_waiting}</p>
		{/each}
	</section>

	{#if status?.project}
		<ProjectCard
			project={status.project}
			{can_run}
			limit={3}
			compact
		/>
	{:else if status}
		<p class="text-muted-foreground">
			{factory_page_copy.no_project}
		</p>
	{/if}

	<section class="grid gap-2">
		<h2 class={label}>{room_copy.this_room}</h2>
		<p class="text-xs text-muted-foreground tabular-nums">
			{room_copy.room_facts(
				room.turns,
				money(room.cost),
				at_time(room.started_at),
			)}
		</p>
		{#if stop}
			<Button
				variant="outline"
				size="sm"
				class="justify-self-start"
				disabled={stopping}
				aria-label={room_copy.stop_label}
				onclick={stop_room}
			>
				<SquareIcon />{stopping
					? room_menu_copy.stopping
					: room_copy.stop}
			</Button>
		{/if}
		{#if said}
			<p role="status" class="text-xs text-muted-foreground">
				{said}
			</p>
		{/if}
	</section>
</aside>
