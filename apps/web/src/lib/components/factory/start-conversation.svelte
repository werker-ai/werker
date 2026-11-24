<script lang="ts">
	import RecipientPicker from '#lib/components/factory/recipient-picker.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import {
		mentioned_members,
		with_new_mentions,
	} from '#lib/mentions.js';
	import { factory_detail_copy } from '#lib/messaging.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import { untrack } from 'svelte';

	let {
		members,
		default_recipients,
		create,
		send,
		open,
		hold = '',
	}: {
		members: readonly { id: string; name: string; role?: string }[];
		/** Agent IDs addressed until the user picks others: the lead. */
		default_recipients: readonly string[];
		create: (subject: string) => Promise<string>;
		send: (input: {
			thread_id: string;
			recipient_agent_ids: string[];
			content: string;
			idempotency_key: string;
		}) => Promise<void>;
		open: (thread_id: string) => Promise<void>;
		/**
		 * Why a message cannot be sent yet (the team is being set up).
		 * The message can still be written, and is kept until it can.
		 */
		hold?: string;
	} = $props();

	const id = $props.id();
	let message = $state('');
	let recipients = $state(untrack(() => [...default_recipients]));
	let pending = $state(false);
	let mentioned: string[] = [];

	// Typing @name addresses that member, as ticking it would.
	function on_input() {
		const now = mentioned_members(message, members);

		recipients = with_new_mentions(
			recipients,
			mentioned,
			now,
			members,
		);
		mentioned = now;
	}

	let failure = $state('');

	let attempt = $state<{
		thread_id: string;
		recipient_agent_ids: string[];
		content: string;
		idempotency_key: string;
		sent: boolean;
	} | null>(null);

	const can_submit = $derived(
		!hold &&
			!pending &&
			message.trim().length > 0 &&
			recipients.length > 0,
	);

	const action = $derived.by(() => {
		if (pending) return factory_detail_copy.starting;

		if (attempt?.sent) return factory_detail_copy.open;

		if (attempt) return factory_detail_copy.retry;

		return factory_detail_copy.start;
	});

	async function start(event: SubmitEvent) {
		event.preventDefault();

		if (!can_submit) return;

		pending = true;
		failure = '';

		try {
			if (!attempt) {
				const content = message.trim();
				const brief = content.replace(/\s+/g, ' ');

				const subject =
					brief.length > 80 ? `${brief.slice(0, 79)}…` : brief;

				const thread_id = await create(subject);

				attempt = {
					thread_id,
					recipient_agent_ids: [...recipients],
					content,
					idempotency_key: crypto.randomUUID(),
					sent: false,
				};
			}

			// A rejected send may already have reached the server. Keep its
			// exact payload and key so retry cannot enqueue a second message.
			if (!attempt.sent) {
				await send({
					thread_id: attempt.thread_id,
					recipient_agent_ids: attempt.recipient_agent_ids,
					content: attempt.content,
					idempotency_key: attempt.idempotency_key,
				});
				attempt.sent = true;
			}

			await open(attempt.thread_id);
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}

	function on_keydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing)
			return;
		event.preventDefault();

		if (
			can_submit &&
			event.currentTarget instanceof HTMLTextAreaElement
		)
			event.currentTarget.form?.requestSubmit();
	}
</script>

<form
	onsubmit={start}
	novalidate
	aria-label={factory_detail_copy.start}
	aria-busy={pending}
	class="rounded-xl border bg-card shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
>
	<label class="sr-only" for={id}>{factory_detail_copy.message}</label
	>
	<Textarea
		{id}
		bind:value={message}
		rows={3}
		readonly={pending || attempt !== null}
		placeholder={factory_detail_copy.placeholder}
		aria-describedby={failure
			? `${id}-error${attempt ? ` ${id}-status` : ''}`
			: undefined}
		class="max-h-80 min-h-24 resize-none rounded-none border-0 bg-transparent px-4 pt-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
		onkeydown={on_keydown}
		oninput={on_input}
	/>
	{#if hold}
		<p
			id={`${id}-hold`}
			class="px-4 pb-2 text-sm text-muted-foreground"
			role="status"
		>
			{hold}
		</p>
	{/if}
	{#if failure}
		<p
			id={`${id}-error`}
			class="px-4 pb-2 text-sm wrap-break-word text-destructive"
			role="alert"
		>
			{failure}
		</p>
	{/if}
	{#if failure && attempt}
		<p
			id={`${id}-status`}
			class="px-4 pb-2 text-sm text-muted-foreground"
			role="status"
		>
			{attempt.sent
				? factory_detail_copy.open_hint
				: factory_detail_copy.retry_hint}
		</p>
	{/if}
	<div
		class="flex flex-wrap items-center justify-between gap-2 px-3 pb-3"
	>
		<RecipientPicker
			{members}
			value={recipients}
			onchange={(value) => (recipients = value)}
			disabled={pending || attempt !== null}
		/>
		<Button
			type="submit"
			size="sm"
			class="ms-auto"
			disabled={!can_submit}
		>
			{#if pending}<LoaderCircleIcon class="animate-spin" />
			{:else}
				<ArrowUpIcon />
			{/if}
			{action}
		</Button>
	</div>
</form>
