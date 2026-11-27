<!-- A room's side panel: each member's state, what waits on the person, the project, and this conversation's facts and /stop. -->
<script lang="ts">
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
	} from '#lib/messaging.js';
	import { money } from '#lib/observability-format.js';
	import SquareIcon from '@lucide/svelte/icons/square';
	import type { FactoryStatus } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import MemberMarkView from './member-mark.svelte';
	import MemberState from './member-state.svelte';
	import ProjectCard from './project-card.svelte';

	let {
		factory_id,
		thread_id,
		marks,
		status,
		room,
		can_run,
		stop,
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
	} = $props();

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

	const heading = 'text-xs font-semibold text-muted-foreground';
</script>

<aside
	aria-label={room_copy.panel}
	class="grid min-w-0 content-start gap-6 rounded-xl border bg-card p-4 text-sm"
>
	<section class="grid gap-2">
		<h2 class={heading}>{room_copy.team}</h2>
		<ul class="grid gap-2.5">
			{#each [...marks.values()] as member (member.agent_id)}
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

	<section class="grid gap-2">
		<h2 class={[heading, questions.length && 'text-warning']}>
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
					href={question.thread_id === thread_id
						? `#answer-${question.run_id}`
						: `/factories/${factory_id}/threads/${question.thread_id}`}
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
		<h2 class={heading}>{room_copy.this_room}</h2>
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
