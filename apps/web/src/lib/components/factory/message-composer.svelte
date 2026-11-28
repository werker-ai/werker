<script lang="ts">
	import MentionMirror from '#lib/components/composer/mention-mirror.svelte';
	import RecipientPicker from '#lib/components/factory/recipient-picker.svelte';
	import { TriggerMenu } from '#lib/components/trigger-menu/menu-state.svelte.js';
	import TriggerMenuList from '#lib/components/trigger-menu/trigger-menu.svelte';
	import {
		composer_scope,
		type PickMember,
	} from '#lib/factory/teams.js';
	import {
		mentioned_members,
		with_new_mentions,
	} from '#lib/mentions.js';
	import {
		factory_threads_copy,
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
	import { type ShapeTeam } from '@werkerai/rules';
	import { Button } from '@werkerai/ui/button';
	import { Textarea } from '@werkerai/ui/textarea';
	import { tick, untrack } from 'svelte';

	let {
		members,
		send,
		stop,
		archived = false,
		default_recipients = [],
		teams = [],
		room_team_id = null,
		placeholder = factory_threads_copy.placeholder,
	}: {
		members: PickMember[];
		send: (input: {
			recipient_agent_ids: string[];
			content: string;
			idempotency_key: string;
		}) => Promise<void>;
		/**
		 * Stops the team's work in this room, for `/stop`: how many turns
		 * it stopped here and in rooms opened from here. Without it the
		 * command is not offered.
		 */
		stop?: () => Promise<{ here: number; elsewhere: number }>;
		archived?: boolean;
		/** Agent IDs addressed until the user picks others. */
		default_recipients?: readonly string[];
		/** The factory's teams; with two or more, `@` knows them. */
		teams?: readonly ShapeTeam[];
		/** The room's team; null for the leads' room. */
		room_team_id?: string | null;
		placeholder?: string;
	} = $props();

	const scope = $derived(
		composer_scope(teams, members, room_team_id),
	);

	let recipients = $state(untrack(() => [...default_recipients]));
	let content = $state('');
	let mentioned: string[] = [];

	// Typing @name addresses that member, as ticking it would.
	function on_input() {
		const now = mentioned_members(content, members, scope);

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

	/** What a command did, said under the text box. */
	let notice = $state('');
	let textarea = $state<HTMLTextAreaElement | null>(null);

	// The room's lead: its team's lead, or the factory lead.
	const lead = $derived(
		members.find((member) =>
			scope ? member.id === scope.lead : member.role === 'lead',
		),
	);

	const mentions = $derived(member_groups(members, scope));
	const handles = $derived(member_handles(members, scope));

	// How far the text box is scrolled, for the badges behind it.
	let scroll_top = $state(0);

	const commands = $derived(
		room_command_groups({ status: !!lead, stop: !!stop }),
	);

	const menu = new TriggerMenu<RoomOption>({
		id: 'factory-message',
		groups: (kind) => (kind === 'mention' ? mentions : commands),
		pick: (option) => {
			if (option.action === 'mention') return `@${option.handle}`;

			// Carried out once the command is out of the text box.
			void tick().then(option.action === 'stop' ? stop_room : status);

			return '';
		},
		write: (text) => {
			content = text;
			on_input();
		},
		element: () => textarea,
	});

	/** Runs a command: one at a time, with what it did or why it failed. */
	async function command(work: () => Promise<string>) {
		if (pending || archived) return;

		pending = true;
		failure = '';
		notice = '';

		try {
			notice = await work();
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
			await tick();
			textarea?.focus();
		}
	}

	/** `/status`: a fixed request for a report, sent to the lead. */
	const status = () =>
		command(async () => {
			if (!lead) throw new Error(room_menu_copy.no_lead);

			await send({
				recipient_agent_ids: [lead.id],
				content: room_menu_copy.status_request,
				idempotency_key: crypto.randomUUID(),
			});

			return '';
		});

	/** `/stop`: every turn of this room, and what they set off. */
	const stop_room = () =>
		command(async () => {
			const stopped = await stop?.();

			return stopped
				? room_menu_copy.stopped(stopped.here, stopped.elsewhere)
				: '';
		});

	const can_submit = $derived(
		recipients.length > 0 &&
			!!content.trim() &&
			!pending &&
			!archived,
	);

	// With the menu open, Enter picks from it instead of sending.
	function on_keydown(event: KeyboardEvent) {
		if (menu.keydown(event)) return;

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
		notice = '';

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
		<div class="relative">
			<MentionMirror
				text={content}
				{handles}
				{scroll_top}
				class="px-4 pt-3 pb-2 text-base md:text-sm"
			/>
			<Textarea
				id="factory-message"
				bind:ref={textarea}
				bind:value={content}
				{...menu.props}
				rows={3}
				{placeholder}
				aria-describedby="factory-message-hint"
				disabled={pending}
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
				class="relative max-h-80 min-h-20 resize-none scrollbar-gutter-stable rounded-none border-0 px-4 pt-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
			/>
			<TriggerMenuList
				{menu}
				side="top"
				label={menu.kind === 'command'
					? room_menu_copy.command_menu
					: room_menu_copy.mention_menu}
			/>
		</div>
		{#if notice}
			<p
				role="status"
				class="px-4 pb-2 text-sm text-muted-foreground"
			>
				{notice}
			</p>
		{/if}
		{#if failure}
			<p role="alert" class="px-4 pb-2 text-sm text-destructive">
				{failure}
			</p>
		{/if}
		<div class="flex items-center gap-2 px-2 pb-2">
			<RecipientPicker
				{members}
				{teams}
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
