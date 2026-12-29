<script lang="ts">
	import { conversation_groups } from '#lib/factory/conversations.js';
	import type { MemberMark } from '#lib/factory/marks.js';
	import { at_time, room_pill, short } from '#lib/factory/status.js';
	import {
		factory_detail_copy,
		factory_page_copy,
		item_copy,
	} from '#lib/messaging.js';
	import { line_enter } from '#lib/motion.js';
	import MessagesSquareIcon from '@lucide/svelte/icons/messages-square';
	import type {
		FactoryRoomState,
		FactoryThread,
	} from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import * as Empty from '@werkerai/ui/empty';
	import RoomBadge from './team.svelte';

	let {
		factory_id,
		threads,
		can_start,
		rooms = [],
		marks = new Map(),
		teams = [],
	}: {
		factory_id: string;
		threads: readonly FactoryThread[];
		can_start: boolean;
		/** Where each room stands, from the factory's status. */
		rooms?: readonly FactoryRoomState[];
		marks?: ReadonlyMap<string, MemberMark>;
		/** The factory's teams; with two or more each row shows its team. */
		teams?: readonly { id: string; name: string }[];
	} = $props();

	const team_name = $derived(
		new Map(teams.map((team) => [team.id, team.name])),
	);

	// A room of a team that is gone again is the leads' room.
	const room_of = (team_id: string | null) =>
		team_id !== null && team_name.has(team_id) ? team_id : null;

	const state_of = $derived(
		new Map(rooms.map((room) => [room.thread_id, room])),
	);

	// What needs the person first, then what is being worked on.
	const groups = $derived(conversation_groups(threads, state_of));

	const pill_class = {
		working: 'border-info text-info',
		waiting: 'border-warning text-warning',
		answered: 'border-success text-success',
	} as const;
</script>

<section
	class="grid gap-3"
	aria-label={factory_detail_copy.conversations}
>
	{#each groups as group (group.kind)}
		<h2
			class={[
				'text-sm font-medium',
				group.kind === 'waiting'
					? 'text-warning'
					: 'text-muted-foreground',
			]}
		>
			{item_copy.group[group.kind]}
		</h2>
		<ul
			class={[
				'divide-y rounded-xl border bg-card',
				group.kind === 'waiting' && 'border-warning/60',
			]}
		>
			{#each group.threads as thread (thread.id)}
				{const room = $derived(state_of.get(thread.id))}
				{const pill = $derived(room_pill(room))}
				{const author = $derived(
					room?.last?.author_agent_id
						? marks.get(room.last.author_agent_id)
						: undefined,
				)}
				<li in:line_enter>
					<a
						class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 rounded-lg px-4 py-3 transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
						href={`/factories/${factory_id}/threads/${thread.id}`}
					>
						<span class="flex min-w-0 items-center gap-2">
							{#if teams.length > 1}
								{const team_id = $derived(room_of(thread.team_id))}
								<RoomBadge {teams} {team_id} />
							{/if}
							<span class="min-w-0 truncate text-sm font-medium">
								{thread.subject}
							</span>
						</span>
						<span
							class="row-span-2 flex flex-col items-end gap-1 text-xs text-muted-foreground"
						>
							{#if thread.status === 'archived'}
								<Badge variant="secondary">
									{factory_detail_copy.archived}
								</Badge>
							{:else if pill}
								<Badge variant="outline" class={pill_class[pill]}>
									{factory_page_copy.pill[pill]}
								</Badge>
							{/if}
							{#if room?.last}
								<span class="tabular-nums">
									{at_time(room.last.created_at)}
								</span>
							{/if}
						</span>
						{#if room?.last}
							<span
								class="min-w-0 truncate text-xs text-muted-foreground"
							>
								<span class={['font-medium', author?.tone.text]}>
									{author?.name ?? factory_page_copy.last_by_you}:
								</span>
								{short(room.last.excerpt, 140)}
							</span>
						{/if}
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<Empty.Root class="border border-dashed py-10">
			<Empty.Header>
				<Empty.Media variant="icon">
					<MessagesSquareIcon />
				</Empty.Media>
				<Empty.Title>
					{factory_detail_copy.no_conversations}
				</Empty.Title>
				<Empty.Description>
					{can_start
						? factory_detail_copy.conversation_hint
						: factory_detail_copy.read_only_hint}
				</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{/each}
</section>
