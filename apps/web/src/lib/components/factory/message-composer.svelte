<script lang="ts">
	import RecipientPicker from '#lib/components/factory/recipient-picker.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import {
		mentioned_members,
		with_new_mentions,
	} from '#lib/mentions.js';
	import { factory_threads_copy } from '#lib/messaging.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import { tick, untrack } from 'svelte';

	let {
		members,
		send,
		archived = false,
		default_recipients = [],
	}: {
		members: { id: string; name: string; role?: string }[];
		send: (input: {
			recipient_agent_ids: string[];
			content: string;
			idempotency_key: string;
		}) => Promise<void>;
		archived?: boolean;
		/** Agent IDs addressed until the user picks others. */
		default_recipients?: readonly string[];
	} = $props();

	let recipients = $state(untrack(() => [...default_recipients]));
	let content = $state('');
	let mentioned: string[] = [];

	// Typing @name addresses that member, as ticking it would.
	function on_input() {
		const now = mentioned_members(content, members);

		recipients = with_new_mentions(
			recipients,
			mentioned,
			now,
			members,
		);
		mentioned = now;
	}

	let pending = $state(false);
	let failure = $state('');
	let textarea = $state<HTMLTextAreaElement | null>(null);

	const can_submit = $derived(
		recipients.length > 0 &&
			!!content.trim() &&
			!pending &&
			!archived,
	);

	function on_keydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing)
			return;
		event.preventDefault();

		if (can_submit) textarea?.form?.requestSubmit();
	}

	let attempt:
		| { recipients: string; content: string; key: string }
		| undefined;

	async function submit(event: SubmitEvent) {
		event.preventDefault();

		if (pending || archived) return;

		failure = '';

		if (!recipients.length || !content.trim()) {
			failure = factory_threads_copy.message_required;

			return;
		}

		const text = content.trim();

		// The same message to the same members reuses its key, so a retry
		// after a lost response cannot queue the turns twice.
		const addressed = recipients.join(',');

		if (
			!attempt ||
			attempt.recipients !== addressed ||
			attempt.content !== text
		) {
			attempt = {
				recipients: addressed,
				content: text,
				key: crypto.randomUUID(),
			};
		}

		pending = true;

		try {
			await send({
				recipient_agent_ids: [...recipients],
				content: text,
				idempotency_key: attempt.key,
			});
			attempt = undefined;
			content = '';
			mentioned = [];
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
			await tick();
			textarea?.focus();
		}
	}
</script>

{#if archived}
	<p role="status" class="text-sm text-muted-foreground">
		{factory_threads_copy.archived}
	</p>
{:else}
	<form
		onsubmit={submit}
		novalidate
		aria-busy={pending}
		class="rounded-xl border bg-card shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
	>
		<label class="sr-only" for="factory-message">
			{factory_threads_copy.message}
		</label>
		<Textarea
			id="factory-message"
			bind:ref={textarea}
			bind:value={content}
			rows={3}
			placeholder={factory_threads_copy.placeholder}
			aria-describedby="factory-message-hint"
			disabled={pending}
			onkeydown={on_keydown}
			oninput={on_input}
			class="max-h-80 min-h-20 resize-none rounded-none border-0 px-4 pt-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
		/>
		{#if failure}
			<p role="alert" class="px-4 pb-2 text-sm text-destructive">
				{failure}
			</p>
		{/if}
		<div class="flex items-center gap-2 px-2 pb-2">
			<RecipientPicker
				{members}
				value={recipients}
				onchange={(value) => (recipients = value)}
				disabled={pending}
				onclose={() => textarea?.focus()}
			/>
			<Button
				type="submit"
				size="icon"
				class="ms-auto size-8 rounded-full"
				disabled={!can_submit}
				aria-label={pending
					? factory_threads_copy.sending
					: factory_threads_copy.send}
			>
				{#if pending}
					<LoaderCircleIcon class="animate-spin" />
				{:else}
					<ArrowUpIcon />
				{/if}
			</Button>
		</div>
	</form>
	<p id="factory-message-hint" class="text-xs text-muted-foreground">
		{factory_threads_copy.keyboard_hint}
	</p>
{/if}
