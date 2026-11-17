<script lang="ts">
	import MessageComposer from '#lib/components/factory/message_composer.svelte';
	import ThreadMessages from '#lib/components/factory/thread_messages.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import {
		archive_factory_thread,
		get_factory,
		send_factory_message,
		watch_factory_thread,
	} from '#lib/factories.remote.js';
	import { factory_threads_copy, product } from '#lib/messaging.js';
	import { page } from '$app/state';
	import ArchiveIcon from '@lucide/svelte/icons/archive';
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';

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

	const feed = $derived(watch_factory_thread(key));

	const [factory, detail] = $derived(
		await Promise.all([get_factory(factory_id), feed]),
	);

	const name_for = (id: string | null) =>
		factory.members.find((member) => member.agent_id === id)?.name ??
		factory_threads_copy.agent;

	const messages = $derived(
		detail.messages.map((message) => ({
			id: message.id,
			is_user: message.author === 'user',
			author:
				message.author === 'user'
					? factory_threads_copy.you
					: name_for(message.author_agent_id),
			recipients: message.recipient_agent_id
				? [name_for(message.recipient_agent_id)]
				: [],
			body: message.content,
			created_at: message.created_at,
			run_id: message.run_id,
			terminal_status: message.terminal_status,
			artifacts: message.artifacts.map((file) => ({
				id: file.id,
				name: file.name,
				href: `/runs/${file.run_id}/files/${file.id}`,
			})),
		})),
	);
</script>

<svelte:head>
	<title>{detail.thread.subject} | {product.name}</title>
</svelte:head>
<div
	class="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-6 p-4 md:p-6"
>
	<header class="grid gap-3 border-b pb-4">
		<div class="flex min-w-0 items-center justify-between gap-2">
			<Button
				href={`/factories/${factory_id}`}
				variant="ghost"
				size="sm"
				class="-ms-2.5 min-w-0 shrink text-muted-foreground"
			>
				<ArrowLeftIcon />
				<span class="truncate">{factory.name}</span>
			</Button>
			{#if page.data.run_permissions.run_agent && detail.thread.status === 'open'}
				<Button
					variant="ghost"
					size="sm"
					class="text-muted-foreground"
					disabled={archiving}
					onclick={archive}
				>
					<ArchiveIcon />
					{archiving
						? factory_threads_copy.archiving
						: factory_threads_copy.archive}
				</Button>
			{/if}
		</div>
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
	</header>
	{#if !feed.connected}
		<p role="status" class="text-sm text-muted-foreground">
			{factory_threads_copy.refresh_failed}
		</p>
	{/if}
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
					default_recipient={factory.members.find(
						(member) => member.role === 'lead',
					)?.agent_id}
					members={factory.members.map((member) => ({
						id: member.agent_id,
						name: member.name,
					}))}
					archived={detail.thread.status === 'archived'}
					send={async (input) => {
						await send_factory_message({ ...key, ...input });
					}}
				/>
			</div>
		{/key}
	{/if}
</div>
