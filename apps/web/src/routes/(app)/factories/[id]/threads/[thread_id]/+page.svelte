<script lang="ts">
	import FollowedFeed from '#lib/components/factory/followed-feed.svelte';
	import MemberMark from '#lib/components/factory/member-mark.svelte';
	import MessageComposer from '#lib/components/factory/message-composer.svelte';
	import RoomLive from '#lib/components/factory/room-live.svelte';
	import RoomPanel from '#lib/components/factory/room-panel.svelte';
	import ThreadMessages from '#lib/components/factory/thread-messages.svelte';
	import LiveIndicator from '#lib/components/live-indicator.svelte';
	import {
		archive_factory_thread,
		get_factory,
		get_factory_thread,
		send_factory_message,
		stop_factory_room,
	} from '#lib/factories.remote.js';
	import { room_feed } from '#lib/factory/fold.js';
	import { member_marks } from '#lib/factory/marks.js';
	import { room_messages } from '#lib/factory/room-view.js';
	import { local_midnight } from '#lib/factory/status.js';
	import { live_events } from '#lib/live-events.js';
	import {
		factory_threads_copy,
		product,
		room_copy,
	} from '#lib/messaging.js';
	import { page } from '$app/state';
	import ArchiveIcon from '@lucide/svelte/icons/archive';
	import PanelRightIcon from '@lucide/svelte/icons/panel-right';
	import type { FactoryStatus } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Sheet from '@werkerai/ui/sheet';
	import { fromStore } from 'svelte/store';

	let archiving = $state(false);
	let archive_error = $state(false);

	async function archive() {
		archiving = true;
		archive_error = false;

		try {
			await archive_factory_thread(key);
		} catch {
			archive_error = true;
		} finally {
			archiving = false;
		}
	}

	const factory_id = $derived(page.params.id ?? '');
	const thread_id = $derived(page.params.thread_id ?? '');
	const key = $derived({ factory_id, thread_id });

	const [factory, first] = $derived(
		await Promise.all([
			get_factory(factory_id),
			get_factory_thread(key),
		]),
	);

	// The room as it was read, then as the stream reports it. The
	// stream closes when the room is left or another is opened.
	const live = $derived(
		fromStore(
			live_events<{
				thread: typeof first | null;
				status: FactoryStatus;
			}>(
				`/factories/${factory_id}/threads/${thread_id}/activity?since=${encodeURIComponent(local_midnight())}`,
				['thread', 'status'],
			),
		),
	);

	const detail = $derived(live.current.thread ?? first);

	// The lead first, then the specialists as the factory lists them.
	const ordered = $derived(
		[...factory.members].sort(
			(a, b) => Number(b.role === 'lead') - Number(a.role === 'lead'),
		),
	);

	const marks = $derived(member_marks(ordered));

	const feed = $derived(
		room_feed(
			room_messages(detail.messages, detail.turns, marks),
			detail.turns,
		),
	);

	// What the feed holds: its messages and its live rows.
	const feed_size = $derived(
		detail.messages.length +
			detail.turns.filter((turn) =>
				['queued', 'running', 'needs_input'].includes(turn.status),
			).length,
	);

	const lead = $derived(
		factory.members.find((member) => member.role === 'lead'),
	);
</script>

<svelte:head>
	<title>{detail.thread.subject} | {product.name}</title>
</svelte:head>

<!-- A chat: the room fills the space under the app's header and does
     not scroll; its header stays at the top, the composer at the
     bottom, and only the feed (and, beside it, the panel) scrolls. -->
<div
	class="grid h-[calc(100svh-4rem)] w-full min-w-0 grid-rows-[minmax(0,1fr)] gap-6 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:h-[calc(100svh-5rem)] md:px-6 md:pt-6 lg:grid-cols-[minmax(0,1fr)_24rem]"
>
	<div class="flex min-h-0 min-w-0 flex-col gap-4">
		<header
			class="flex shrink-0 flex-wrap items-start gap-x-3 gap-y-2 border-b pb-3"
		>
			<div class="grid min-w-[min(100%,16rem)] flex-1 gap-1">
				<div class="flex flex-wrap items-center gap-2">
					<h1
						class="min-w-0 text-xl font-semibold tracking-tight wrap-anywhere"
					>
						{detail.thread.subject}
					</h1>
					{#if detail.thread.status === 'archived'}
						<Badge variant="secondary">
							{factory_threads_copy.archived_label}
						</Badge>
					{/if}
				</div>
				<p
					class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
				>
					<a
						href={`/factories/${factory_id}`}
						class="min-w-0 truncate text-muted-foreground underline-offset-4 hover:underline"
					>
						{factory.name}
					</a>
					{#if detail.opened_from}
						<span class="min-w-0 text-muted-foreground">
							{factory_threads_copy.opened_from}
							<a
								href={`/factories/${factory_id}/threads/${detail.opened_from.id}`}
								class="underline underline-offset-4 hover:text-foreground"
							>
								{detail.opened_from.subject}
							</a>
						</span>
					{/if}
					<LiveIndicator connected={live.current.connected} />
				</p>
				{#if detail.participants.length > 0}
					<ul
						class="hidden flex-wrap items-center gap-1.5 pt-1 sm:flex"
						aria-label={factory_threads_copy.in_room}
					>
						{#each detail.participants as agent_id (agent_id)}
							{@const member = marks.get(agent_id)}
							<li>
								<Badge variant="outline" class="gap-1.5 ps-1">
									<MemberMark {member} size="sm" />
									{member?.name ?? factory_threads_copy.agent}
								</Badge>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
			<Sheet.Root>
				<Sheet.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="outline"
							size="sm"
							class="lg:hidden"
						>
							<PanelRightIcon />{room_copy.panel_button}
						</Button>
					{/snippet}
				</Sheet.Trigger>
				<Sheet.Content
					class="w-full gap-0 overflow-y-auto sm:max-w-sm"
				>
					<Sheet.Header class="border-b pe-12">
						<Sheet.Title>{room_copy.panel}</Sheet.Title>
					</Sheet.Header>
					<div class="p-4">{@render panel()}</div>
				</Sheet.Content>
			</Sheet.Root>
			{#if page.data.run_permissions.run_agent && detail.thread.status === 'open'}
				<Button
					variant="outline"
					size="sm"
					disabled={archiving}
					onclick={archive}
				>
					<ArchiveIcon />
					{archiving
						? factory_threads_copy.archiving
						: factory_threads_copy.archive}
				</Button>
			{/if}
		</header>
		{#if archive_error}
			<p role="alert" class="text-sm text-destructive">
				{factory_threads_copy.archive_failed}
			</p>
		{/if}
		<FollowedFeed count={feed_size}>
			<ThreadMessages {feed} {marks} {factory_id} />
			<RoomLive
				turns={detail.turns}
				messages={detail.messages}
				{marks}
				subject={detail.thread.subject}
				can_answer={page.data.run_permissions.run_workflow}
			/>
		</FollowedFeed>
		{#if page.data.run_permissions.run_agent}
			{#key `${factory_id}:${thread_id}`}
				<div class="grid shrink-0 gap-2">
					<MessageComposer
						default_recipients={lead ? [lead.agent_id] : []}
						members={ordered.map((member) => ({
							id: member.agent_id,
							name: member.name,
							role: member.role,
						}))}
						archived={detail.thread.status === 'archived'}
						send={async (input) => {
							await send_factory_message({ ...key, ...input });
						}}
						stop={page.data.run_permissions.stop
							? () => stop_factory_room(key)
							: undefined}
					/>
				</div>
			{/key}
		{/if}
	</div>
	<div class="hidden min-h-0 overflow-y-auto lg:block">
		{@render panel()}
	</div>
</div>

{#snippet panel()}
	<RoomPanel
		{factory_id}
		{thread_id}
		{marks}
		status={live.current.status}
		room={{
			turns: detail.turns.length,
			cost: detail.cost.cost,
			started_at: detail.thread.created_at,
		}}
		can_run={page.data.run_permissions.run_workflow}
		stop={page.data.run_permissions.stop &&
		page.data.run_permissions.run_agent &&
		detail.thread.status === 'open'
			? () => stop_factory_room(key)
			: undefined}
	/>
{/snippet}
