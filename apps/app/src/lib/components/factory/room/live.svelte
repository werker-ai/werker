<!-- Work in progress in a room: who is working, on what, for how long; and questions waiting for the person, with the answer form. -->
<script lang="ts">
	import { clock } from '#lib/clock.svelte.js';
	import { format_duration, parse_time } from '#lib/duration.js';
	import type { MemberMark } from '#lib/factory/marks.js';
	import { short } from '#lib/factory/status.js';
	import {
		factory_threads_copy,
		member_state_copy,
		room_copy,
	} from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import type { FactoryMessage, FactoryTurn } from '@werkerai/domain';
	import { status_in, working_run_statuses } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import MemberMarkView from '../member-mark.svelte';
	import WaitingCard from '../waiting-card.svelte';

	let {
		turns,
		messages,
		marks,
		subject,
		can_answer,
	}: {
		turns: readonly FactoryTurn[];
		messages: readonly FactoryMessage[];
		marks: ReadonlyMap<string, MemberMark>;
		/** The room's subject, for questions. */
		subject: string;
		can_answer: boolean;
	} = $props();

	const by_id = $derived(
		new Map(messages.map((message) => [message.id, message])),
	);

	const working = $derived(
		turns.filter((turn) =>
			status_in(working_run_statuses, turn.status),
		),
	);

	const asking = $derived(
		turns.filter(
			(turn) => turn.status === 'needs_input' && turn.needs,
		),
	);

	/** What a turn answers: the member's message, or the person's. */
	function about(turn: FactoryTurn) {
		const answered = by_id.get(turn.message_id);

		if (!answered?.author_agent_id) return room_copy.your_message;

		const from = marks.get(answered.author_agent_id)?.mark ?? '';

		return member_state_copy.answering(
			from,
			short(answered.content, 60),
		);
	}

	function doing(turn: FactoryTurn) {
		if (turn.status === 'queued') return room_copy.queued;

		return turn.listening
			? factory_threads_copy.turn_state.reading
			: factory_threads_copy.turn_state.working;
	}

	function elapsed(turn: FactoryTurn) {
		if (!turn.started_at) return '';

		return format_duration(clock.now - parse_time(turn.started_at));
	}
</script>

{#each working as turn (turn.run_id)}
	{const member = $derived(marks.get(turn.agent_id))}
	<div
		transition:slide_open
		role="status"
		class="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border bg-card px-3 py-2 text-sm text-muted-foreground sm:ms-8"
	>
		<MemberMarkView {member} />
		<span class="min-w-0 flex-1 truncate">
			<b class={['font-medium', member?.tone.text]}>
				{member?.name ?? factory_threads_copy.agent}
			</b>
			{doing(turn)} · {about(turn)}
		</span>
		<span
			class="h-1 w-16 overflow-hidden rounded-full bg-muted"
			aria-hidden="true"
		>
			<span
				class="block h-full w-1/2 animate-pulse rounded-full bg-info motion-reduce:animate-none"
			></span>
		</span>
		<span class="text-xs tabular-nums">{elapsed(turn)}</span>
		<Button variant="ghost" size="sm" href={`/runs/${turn.run_id}`}>
			{factory_threads_copy.run}<ArrowUpRightIcon />
		</Button>
	</div>
{/each}

{#each asking as turn (turn.run_id)}
	<div transition:slide_open class="sm:ms-8">
		<WaitingCard
			question={{ ...turn, subject }}
			member={marks.get(turn.agent_id)}
			{can_answer}
		/>
	</div>
{/each}
