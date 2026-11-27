<script lang="ts">
	import MessageComposer from '#lib/components/factory/message-composer.svelte';
	import ThreadMessages from '#lib/components/factory/thread-messages.svelte';
	import LiveIndicator from '#lib/components/live-indicator.svelte';
	import {
		archive_factory_thread,
		get_factory,
		get_factory_thread,
		send_factory_message,
		stop_factory_room,
	} from '#lib/factories.remote.js';
	import { live_events } from '#lib/live-events.js';
	import { factory_threads_copy, product } from '#lib/messaging.js';
	import { page } from '$app/state';
	import ArchiveIcon from '@lucide/svelte/icons/archive';
	import type { FactoryTurn } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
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
			live_events<{ thread: typeof first | null }>(
				`/factories/${factory_id}/threads/${thread_id}/activity`,
				['thread'],
			),
		),
	);

	const detail = $derived(live.current.thread ?? first);

	const name_for = (id: string | null) =>
		factory.members.find((member) => member.agent_id === id)?.name ??
		factory_threads_copy.agent;

	// A turn with a reply shows as that reply; the rest show their state
	// under the message they answer.
	const replied = $derived(
		new Set(detail.messages.map((message) => message.run_id)),
	);

	function turn_state(
		turn: FactoryTurn,
	):
		| 'working'
		| 'reading'
		| 'needs_input'
		| 'failed'
		| 'cancelled'
		| 'empty'
		| undefined {
		if (turn.status === 'queued' || turn.status === 'running')
			return turn.listening ? 'reading' : 'working';

		// A member that read along and stayed quiet has nothing to show.
		if (turn.listening && turn.status !== 'needs_input')
			return turn.status === 'failed' ? 'failed' : undefined;

		if (turn.status === 'done')
			return replied.has(turn.run_id) ? undefined : 'empty';

		return turn.status;
	}

	const messages = $derived(
		detail.messages.map((message) => ({
			id: message.id,
			is_user: message.author === 'user',
			author:
				message.author === 'user'
					? factory_threads_copy.you
					: name_for(message.author_agent_id),
			recipients: message.recipients.map(name_for),
			body: message.content,
			created_at: message.created_at,
			run_id: message.run_id,
			turns: detail.turns.flatMap((turn) => {
				const state = turn_state(turn);

				return turn.message_id === message.id && state
					? [
							{
								run_id: turn.run_id,
								name: name_for(turn.agent_id),
								state,
							},
						]
					: [];
			}),
			opened_room: message.opened_room && {
				subject: message.opened_room.subject,
				href: `/factories/${factory_id}/threads/${message.opened_room.id}`,
			},
			artifacts: message.artifacts.map((file) => ({
				id: file.id,
				name: file.name,
				href: `/runs/${file.run_id}/files/${file.id}`,
			})),
		})),
	);

	const lead = $derived(
		factory.members.find((member) => member.role === 'lead'),
	);
</script>

<svelte:head>
	<title>{detail.thread.subject} | {product.name}</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	<header
		class="flex flex-wrap items-start gap-x-3 gap-y-2 border-b pb-4"
	>
		<div class="grid min-w-0 flex-1 gap-1">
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
			<p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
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
					class="flex flex-wrap items-center gap-1.5 pt-1"
					aria-label={factory_threads_copy.in_room}
				>
					{#each detail.participants as agent_id (agent_id)}
						<li>
							<Badge variant="outline">{name_for(agent_id)}</Badge>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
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
	<ThreadMessages {messages} />
	{#if page.data.run_permissions.run_agent}
		{#key `${factory_id}:${thread_id}`}
			<div class="grid gap-2 pt-2">
				<MessageComposer
					default_recipients={lead ? [lead.agent_id] : []}
					members={factory.members.map((member) => ({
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
