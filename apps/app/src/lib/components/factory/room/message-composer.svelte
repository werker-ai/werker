<!-- A room's composer: sends into the room, keeping one idempotency key per message so a retry cannot queue it twice, with `/status` to the lead and `/stop`. The message box is input.svelte. -->
<script lang="ts">
	import RoomInput from '#lib/components/factory/room/input.svelte';
	import type { PickMember } from '#lib/factory/teams.js';
	import {
		factory_threads_copy,
		room_menu_copy,
	} from '#lib/messaging.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import type { ShapeTeam } from '@werkerai/rules';
	import { Button } from '@werkerai/ui/button';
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

	let input = $state<RoomInput>();
	let recipients = $state(untrack(() => [...default_recipients]));
	let content = $state('');
	let pending = $state(false);
	let failure = $state('');

	/** What a command did, said under the text box. */
	let notice = $state('');
	let textarea = $state<HTMLTextAreaElement | null>(null);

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

	/** `/status`: a fixed request for a report, sent to the lead; `/stop`: every turn of this room, and what they set off. */
	const on_command = (
		action: 'status' | 'stop',
		lead: PickMember | undefined,
	) =>
		command(async () => {
			if (action === 'stop') {
				const stopped = await stop?.();

				return stopped
					? room_menu_copy.stopped(stopped.here, stopped.elsewhere)
					: '';
			}

			if (!lead) throw new Error(room_menu_copy.no_lead);

			await send({
				recipient_agent_ids: [lead.id],
				content: room_menu_copy.status_request,
				idempotency_key: crypto.randomUUID(),
			});

			return '';
		});

	const can_submit = $derived(
		recipients.length > 0 &&
			!!content.trim() &&
			!pending &&
			!archived,
	);

	let attempt:
		| { recipients: string; content: string; key: string }
		| undefined;

	async function send_message(event: SubmitEvent) {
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
			input?.sync_mentions(true);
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
	<RoomInput
		bind:this={input}
		id="factory-message"
		label={factory_threads_copy.message}
		{placeholder}
		{members}
		{teams}
		{room_team_id}
		bind:message={content}
		bind:recipients
		bind:textarea
		disabled={pending}
		{can_submit}
		stop={!!stop}
		oncommand={on_command}
		menu_side="top"
		describedby="factory-message-hint"
		form={{ onsubmit: send_message, 'aria-busy': pending }}
	>
		{#snippet notes()}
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
		{/snippet}
		{#snippet submit()}
			<Button
				type="submit"
				size="icon"
				class="ms-auto size-8 rounded-full"
				disabled={!can_submit}
				aria-label={
					pending
						? factory_threads_copy.sending
						: factory_threads_copy.send
				}
			>
				{#if pending}
					<LoaderCircleIcon class="animate-spin" />
				{:else}
					<ArrowUpIcon />
				{/if}
			</Button>
		{/snippet}
	</RoomInput>
	<p id="factory-message-hint" class="text-xs text-muted-foreground">
		{factory_threads_copy.keyboard_hint}
	</p>
{/if}
