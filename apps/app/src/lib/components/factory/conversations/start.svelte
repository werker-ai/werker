<!-- Starts a conversation: chooses the room (with teams), creates it, sends the first message and opens it, keeping the created room and the message's key so a retry neither opens a second room nor queues it twice. The message box is room/input.svelte. -->
<script lang="ts">
	import RoomInput from '#lib/components/factory/room/input.svelte';
	import { room_tone } from '#lib/factory/marks.js';
	import {
		composer_scope,
		shape_of,
		type PickMember,
	} from '#lib/factory/teams.js';
	import {
		factory_detail_copy,
		room_menu_copy,
		team_rooms_copy,
	} from '#lib/messaging.js';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import { has_teams, type ShapeTeam } from '@werkerai/rules';
	import { Button } from '@werkerai/ui/button';
	import * as Select from '@werkerai/ui/select';
	import { tick, untrack } from 'svelte';

	let {
		members,
		default_recipients,
		create,
		send,
		open,
		hold = '',
		teams = [],
	}: {
		members: readonly PickMember[];
		/** Agent IDs addressed until the user picks others: the lead. */
		default_recipients: readonly string[];
		/**
		 * Opens the conversation. With teams, `team_id` is the room's team
		 * (null for the leads' room); with one, it is not passed.
		 */
		create: (
			subject: string,
			team_id?: string | null,
		) => Promise<string>;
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
		/** The factory's teams; with two or more the room's team is chosen. */
		teams?: readonly ShapeTeam[];
	} = $props();

	const id = $props.id();

	const teamed = $derived(has_teams(shape_of(teams, members)));

	/** The room's team: a team's ID, or `leads` for the leads' room. */
	let room = $state('leads');

	const room_team_id = $derived(room === 'leads' ? null : room);

	const room_name = (value: string) =>
		teams.find((team) => team.id === value)?.name ??
		team_rooms_copy.leads_room;

	let input = $state<RoomInput>();
	let message = $state('');
	let recipients = $state(untrack(() => [...default_recipients]));
	let pending = $state(false);
	let failure = $state('');
	let textarea = $state<HTMLTextAreaElement | null>(null);

	// A new room is addressed to its lead until the person picks others.
	function choose_room(value: string) {
		room = value;

		const lead = composer_scope(
			teams,
			members,
			value === 'leads' ? null : value,
		)?.lead;

		recipients = lead ? [lead] : [];
		input?.sync_mentions(true);
	}

	/** `/status`: starts the conversation with a fixed request to the lead. */
	async function ask_status(lead: PickMember | undefined) {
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

				const thread_id = teamed
					? await create(subject, room_team_id)
					: await create(subject);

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
</script>

<RoomInput
	bind:this={input}
	{id}
	label={factory_detail_copy.message}
	placeholder={factory_detail_copy.placeholder}
	{members}
	{teams}
	{room_team_id}
	bind:message
	bind:recipients
	bind:textarea
	locked={pending || attempt !== null}
	{can_submit}
	oncommand={(_action, lead) => void ask_status(lead)}
	describedby={
		failure
			? `${id}-error${attempt ? ` ${id}-status` : ''}`
			: undefined
	}
	form={{
		onsubmit: start,
		'aria-label': factory_detail_copy.start,
		'aria-busy': pending,
	}}
>
	{#snippet notes()}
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
	{/snippet}
	{#snippet before_picker()}
		{#if teamed}
			<Select.Root
				type="single"
				value={room}
				onValueChange={choose_room}
				disabled={pending || attempt !== null}
			>
				<Select.Trigger
					size="sm"
					class="max-w-56 border-0 shadow-none"
					aria-label={`${team_rooms_copy.room}: ${room_name(room)}`}
				>
					<span
						aria-hidden="true"
						class={[
							'size-2 rounded-xs',
							room_tone(teams, room_team_id).mark,
						]}
					></span>
					<span class="truncate">{room_name(room)}</span>
				</Select.Trigger>
				<Select.Content>
					<Select.Item
						value="leads"
						label={team_rooms_copy.leads_room}
					/>
					{#each teams as team (team.id)}
						<Select.Item value={team.id} label={team.name} />
					{/each}
				</Select.Content>
			</Select.Root>
		{/if}
	{/snippet}
	{#snippet submit()}
		<Button
			type="submit"
			size="sm"
			class="ms-auto"
			disabled={!can_submit}
		>
			{#if pending}
				<LoaderCircleIcon class="animate-spin" />
			{:else}
				<ArrowUpIcon />
			{/if}
			{action}
		</Button>
	{/snippet}
</RoomInput>
