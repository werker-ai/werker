<script lang="ts">
	import Markdown from '#lib/components/markdown/markdown.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { factory_threads_copy } from '#lib/messaging.js';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import BotIcon from '@lucide/svelte/icons/bot';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import CircleHelpIcon from '@lucide/svelte/icons/circle-question-mark';
	import FileIcon from '@lucide/svelte/icons/file';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MessageSquareIcon from '@lucide/svelte/icons/message-square';
	import MessagesSquareIcon from '@lucide/svelte/icons/messages-square';

	interface Message {
		id: string;
		author: string;
		is_user?: boolean;
		recipients: string[];
		body: string;
		created_at: string;
		run_id?: string | null;
		/** Turns answering this message that have no reply to show. */
		turns?: {
			run_id: string;
			name: string;
			state:
				| 'working'
				| 'reading'
				| 'needs_input'
				| 'failed'
				| 'cancelled'
				| 'empty';
		}[];
		artifacts?: { id: string; name: string; href: string }[];
		/** The room this message's turn opened. */
		opened_room?: { subject: string; href: string } | null;
	}

	let { messages }: { messages: Message[] } = $props();
</script>

<section
	aria-label={factory_threads_copy.messages}
	class="flex min-w-0 flex-col gap-8"
>
	{#each messages as message (message.id)}
		<article
			aria-label={message.author}
			class={[
				'flex min-w-0 flex-col gap-2',
				message.is_user ? 'ms-6 self-end sm:ms-16' : 'w-full',
			]}
		>
			<header
				class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
			>
				{#if !message.is_user}
					<BotIcon class="size-4" />
				{/if}
				<span class="text-sm font-medium text-foreground">
					{message.author}
				</span>
				{#if message.recipients.length}
					<span class="min-w-0 wrap-anywhere">
						{factory_threads_copy.to}: {message.recipients.join(', ')}
					</span>
				{/if}
				<time datetime={message.created_at}>
					{new Date(message.created_at).toLocaleString(undefined, {
						dateStyle: 'medium',
						timeStyle: 'short',
					})}
				</time>
				{#if message.run_id}
					<a
						href={`/runs/${message.run_id}`}
						class="inline-flex items-center gap-0.5 rounded-sm underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						{factory_threads_copy.run}
						<ArrowUpRightIcon class="size-3" />
					</a>
				{/if}
			</header>
			{#if message.body}
				{#if message.is_user}
					<p
						class="rounded-xl bg-muted px-4 py-3 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap"
					>
						{message.body}
					</p>
				{:else}
					<Markdown text={message.body} run_id={message.run_id} />
				{/if}
			{/if}
			{#each message.turns ?? [] as turn (turn.run_id)}
				<p
					role="status"
					class={[
						'flex flex-wrap items-center gap-x-2 gap-y-1 text-sm',
						turn.state === 'failed'
							? 'text-destructive'
							: 'text-muted-foreground',
					]}
				>
					{#if turn.state === 'working' || turn.state === 'reading'}
						<LoaderCircleIcon
							class="size-4 shrink-0 animate-spin motion-reduce:animate-none"
						/>
					{:else if turn.state === 'needs_input'}
						<CircleHelpIcon class="size-4 shrink-0" />
					{:else}
						<CircleAlertIcon class="size-4 shrink-0" />
					{/if}
					<span>
						<span class="font-medium">{turn.name}</span>
						{` ${factory_threads_copy.turn_state[turn.state]}`}
					</span>
					<a
						href={turn.state === 'needs_input'
							? '/decisions'
							: `/runs/${turn.run_id}`}
						class="inline-flex items-center gap-0.5 rounded-sm underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						{turn.state === 'needs_input'
							? factory_threads_copy.answer
							: factory_threads_copy.run}
						<ArrowUpRightIcon class="size-3" />
					</a>
				</p>
			{/each}
			{#if message.opened_room}
				<Button
					variant="outline"
					size="sm"
					href={message.opened_room.href}
					class="h-auto max-w-full self-start py-1.5 whitespace-normal"
				>
					<MessagesSquareIcon />
					<span class="min-w-0 text-start wrap-anywhere">
						{factory_threads_copy.opened_room}: {message.opened_room
							.subject}
					</span>
				</Button>
			{/if}
			{#if message.artifacts?.length}
				<ul class="grid min-w-0 gap-2 sm:grid-cols-2">
					{#each message.artifacts as artifact (artifact.id)}
						<li class="min-w-0">
							<Button
								variant="outline"
								href={artifact.href}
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
		</article>
	{:else}
		<Empty.Root class="py-12">
			<Empty.Header>
				<Empty.Media variant="icon">
					<MessageSquareIcon />
				</Empty.Media>
				<Empty.Description>
					{factory_threads_copy.empty}
				</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{/each}
</section>
