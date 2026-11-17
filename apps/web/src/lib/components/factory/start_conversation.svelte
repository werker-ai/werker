<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { factory_detail_copy } from '#lib/messaging.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';

	let {
		lead_name,
		create,
		send,
		open,
	}: {
		lead_name: string;
		create: (subject: string) => Promise<string>;
		send: (input: {
			thread_id: string;
			content: string;
			idempotency_key: string;
		}) => Promise<void>;
		open: (thread_id: string) => Promise<void>;
	} = $props();

	const id = $props.id();
	let message = $state('');
	let pending = $state(false);
	let failure = $state('');

	let attempt = $state<{
		thread_id: string;
		content: string;
		idempotency_key: string;
		sent: boolean;
	} | null>(null);

	const can_submit = $derived(!pending && message.trim().length > 0);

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
	/>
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
		<span class="min-w-0 truncate text-xs text-muted-foreground">
			{factory_detail_copy.to_lead(lead_name)}
		</span>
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
