<!-- One message the person reads in full: theirs on the right, a member's on the left in its colour. -->
<script lang="ts">
	import Markdown from '#lib/components/markdown/markdown.svelte';
	import RunOutcomeBadge from '#lib/components/run/run-outcome-badge.svelte';
	import type { RoomMessage } from '#lib/factory/room-view.js';
	import { at_time } from '#lib/factory/status.js';
	import { factory_threads_copy } from '#lib/messaging.js';
	import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import FileIcon from '@lucide/svelte/icons/file';
	import MessagesSquareIcon from '@lucide/svelte/icons/messages-square';
	import { Button } from '@werkerai/ui/button';
	import MemberMark from '../member-mark.svelte';

	let {
		message,
		factory_id,
	}: { message: RoomMessage; factory_id: string } = $props();

	const author = $derived(
		message.is_user
			? factory_threads_copy.you
			: (message.member?.name ?? factory_threads_copy.agent),
	);

	const link =
		'inline-flex items-center gap-0.5 rounded-sm underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';
</script>

<article
	aria-label={author}
	class={[
		'flex min-w-0 gap-2.5',
		message.is_user ? 'ms-6 justify-end sm:ms-16' : 'me-2 sm:me-10',
	]}
>
	<div
		class={[
			'flex min-w-0 flex-col gap-1',
			message.is_user && 'items-end',
		]}
	>
		<header
			class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground"
		>
			{#if !message.is_user}
				<MemberMark member={message.member} />
			{/if}
			<span
				class={[
					'text-sm font-medium',
					message.member?.tone.text ?? 'text-foreground',
				]}
			>
				{author}
			</span>
			<span class="inline-flex min-w-0 items-center gap-1">
				<ArrowRightIcon aria-hidden="true" class="size-3 shrink-0" />
				<span class="sr-only">{factory_threads_copy.to}</span>
				<span class="min-w-0 wrap-anywhere">{message.to}</span>
			</span>
			<time datetime={message.created_at}>
				{at_time(message.created_at)}
			</time>
			{#if message.outcome}
				<RunOutcomeBadge outcome={message.outcome} />
			{/if}
			{#if message.run_id}
				<a href={`/runs/${message.run_id}`} class={link}>
					{factory_threads_copy.run}
					<ArrowUpRightIcon class="size-3" />
				</a>
			{/if}
		</header>
		{#if message.content}
			{#if message.is_user}
				<p
					class="max-w-prose rounded-xl bg-muted px-4 py-2.5 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap"
				>
					{message.content}
				</p>
			{:else}
				<div
					class={[
						'max-w-3xl min-w-0 overflow-x-auto rounded-xl px-4 py-3',
						message.member?.tone.bubble ?? 'bg-muted/40',
					]}
				>
					<Markdown text={message.content} run_id={message.run_id} />
				</div>
			{/if}
		{/if}
		{#each message.ended as turn (turn.run_id)}
			<p
				role="status"
				class={[
					'flex flex-wrap items-center gap-x-2 gap-y-1 text-sm',
					turn.state === 'failed'
						? 'text-destructive'
						: 'text-muted-foreground',
				]}
			>
				<CircleAlertIcon class="size-4 shrink-0" />
				<span>
					<span class="font-medium">
						{turn.member?.name ?? factory_threads_copy.agent}
					</span>
					{` ${factory_threads_copy.turn_state[turn.state]}`}
				</span>
				<a href={`/runs/${turn.run_id}`} class={link}>
					{factory_threads_copy.run}
					<ArrowUpRightIcon class="size-3" />
				</a>
			</p>
		{/each}
		{#if message.opened_room}
			<Button
				variant="outline"
				size="sm"
				href={`/factories/${factory_id}/threads/${message.opened_room.id}`}
				class="h-auto max-w-full self-start py-1.5 whitespace-normal"
			>
				<MessagesSquareIcon />
				<span class="min-w-0 text-start wrap-anywhere">
					{factory_threads_copy.opened_room}: {message.opened_room
						.subject}
				</span>
			</Button>
		{/if}
		{#if message.artifacts.length}
			<ul class="grid w-full max-w-3xl min-w-0 gap-2 sm:grid-cols-2">
				{#each message.artifacts as artifact (artifact.id)}
					<li class="min-w-0">
						<Button
							variant="outline"
							href={`/runs/${artifact.run_id}/files/${artifact.id}`}
							class="h-auto w-full justify-start py-2.5 whitespace-normal"
						>
							<FileIcon />
							<span class="sr-only">
								{factory_threads_copy.artifact}:
							</span>
							<span class="min-w-0 text-start wrap-anywhere">
								{artifact.name}
							</span>
						</Button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</article>
