<script lang="ts">
	import MentionMirror from '#lib/components/composer/mention-mirror.svelte';
	import RecipientPicker from '#lib/components/factory/recipient-picker.svelte';
	import { TriggerMenu } from '#lib/components/trigger-menu/menu-state.svelte.js';
	import TriggerMenuList from '#lib/components/trigger-menu/trigger-menu.svelte';
	import {
		mentioned_members,
		with_new_mentions,
	} from '#lib/mentions.js';
	import {
		factory_detail_copy,
		room_menu_copy,
	} from '#lib/messaging.js';
	import {
		member_groups,
		member_handles,
		room_command_groups,
		type RoomOption,
	} from '#lib/room-menu.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import { Button } from '@werkerai/ui/button';
	import { Textarea } from '@werkerai/ui/textarea';
	import { tick, untrack } from 'svelte';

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
	let textarea = $state<HTMLTextAreaElement | null>(null);

	const lead = $derived(
		members.find((member) => member.role === 'lead'),
	);

	const mentions = $derived(member_groups(members));
	const handles = $derived(member_handles(members));

	// How far the text box is scrolled, for the badges behind it.
	let scroll_top = $state(0);

	// No room exists yet, so there is nothing here for /stop to stop.
	const commands = $derived(
		room_command_groups({ status: !!lead, stop: false }),
	);

	const menu = new TriggerMenu<RoomOption>({
		id,
		groups: (kind) => (kind === 'mention' ? mentions : commands),
		pick: (option) => {
			if (option.action === 'mention') return `@${option.handle}`;

			// Carried out once the command is out of the text box.
			void tick().then(ask_status);

			return '';
		},
		write: (text) => {
			message = text;
			on_input();
		},
		element: () => textarea,
	});

	/** `/status`: starts the conversation with a fixed request to the lead. */
	async function ask_status() {
		if (!lead || hold || pending || attempt) return;

		message = room_menu_copy.status_request;
		recipients = [lead.id];
		await tick();
		textarea?.form?.requestSubmit();
	}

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

	// With the menu open, Enter picks from it instead of starting.
	function on_keydown(event: KeyboardEvent) {
		if (menu.keydown(event)) return;

		if (event.key !== 'Enter' || event.shiftKey || event.isComposing)
			return;
		event.preventDefault();

		if (can_submit) textarea?.form?.requestSubmit();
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
	<div class="relative">
		<MentionMirror
			text={message}
			{handles}
			{scroll_top}
			class="px-4 pt-3 pb-2 text-base md:text-sm"
		/>
		<Textarea
			{id}
			bind:ref={textarea}
			bind:value={message}
			{...menu.props}
			rows={3}
			readonly={pending || attempt !== null}
			placeholder={factory_detail_copy.placeholder}
			aria-describedby={failure
				? `${id}-error${attempt ? ` ${id}-status` : ''}`
				: undefined}
			class="relative max-h-80 min-h-24 resize-none scrollbar-gutter-stable rounded-none border-0 bg-transparent px-4 pt-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
			onkeydown={on_keydown}
			onscroll={(event) =>
				(scroll_top = event.currentTarget.scrollTop)}
			oninput={() => {
				menu.sync();
				on_input();
			}}
			onkeyup={() => menu.sync()}
			onclick={() => menu.sync()}
			onblur={() => menu.close()}
		/>
		<TriggerMenuList
			{menu}
			label={menu.kind === 'command'
				? room_menu_copy.command_menu
				: room_menu_copy.mention_menu}
		/>
	</div>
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
