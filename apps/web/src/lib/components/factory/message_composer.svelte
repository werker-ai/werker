<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { factory_threads_copy } from '#lib/messaging.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import { tick, untrack } from 'svelte';

	let {
		members,
		send,
		archived = false,
		default_recipient = '',
	}: {
		members: { id: string; name: string }[];
		send: (input: {
			recipient_agent_id: string;
			content: string;
			idempotency_key: string;
		}) => Promise<void>;
		archived?: boolean;
		default_recipient?: string;
	} = $props();

	let recipient = $state(untrack(() => default_recipient));
	let content = $state('');
	let pending = $state(false);
	let failure = $state('');
	let textarea = $state<HTMLTextAreaElement | null>(null);

	const selected_member = $derived(
		members.find((member) => member.id === recipient),
	);

	const can_submit = $derived(
		!!selected_member && !!content.trim() && !pending && !archived,
	);

	function on_keydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing)
			return;
		event.preventDefault();

		if (can_submit) textarea?.form?.requestSubmit();
	}

	let attempt:
		| { recipient: string; content: string; key: string }
		| undefined;

	async function submit(event: SubmitEvent) {
		event.preventDefault();

		if (pending || archived) return;

		failure = '';

		if (!recipient || !content.trim()) {
			failure = factory_threads_copy.message_required;

			return;
		}

		const text = content.trim();

		if (
			!attempt ||
			attempt.recipient !== recipient ||
			attempt.content !== text
		) {
			attempt = {
				recipient,
				content: text,
				key: crypto.randomUUID(),
			};
		}

		pending = true;

		try {
			await send({
				recipient_agent_id: recipient,
				content: text,
				idempotency_key: attempt.key,
			});
			attempt = undefined;
			content = '';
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
			class="max-h-80 min-h-20 resize-none rounded-none border-0 px-4 pt-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
		/>
		{#if failure}
			<p role="alert" class="px-4 pb-2 text-sm text-destructive">
				{failure}
			</p>
		{/if}
		<div class="flex items-center gap-2 px-2 pb-2">
			<Select.Root
				type="single"
				bind:value={recipient}
				disabled={pending}
				onOpenChangeComplete={(open) => {
					if (!open) textarea?.focus();
				}}
			>
				<Select.Trigger
					size="sm"
					aria-label={factory_threads_copy.to}
					class="min-w-0 border-0 text-muted-foreground shadow-none hover:bg-accent dark:bg-transparent"
				>
					<span class="truncate">
						{factory_threads_copy.to}: {selected_member?.name ??
							factory_threads_copy.choose_recipient}
					</span>
				</Select.Trigger>
				<Select.Content align="start">
					{#each members as member (member.id)}
						<Select.Item value={member.id} label={member.name} />
					{/each}
				</Select.Content>
			</Select.Root>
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
