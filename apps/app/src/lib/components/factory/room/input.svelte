<!-- A room's message box, shared by Start conversation and a room's composer: the text with its @ badges, the @ and / menu, the recipients kept in step with what is mentioned, Enter to send, and the recipient picker. What sending does is the caller's (`onsubmit`). -->
<script lang="ts">
	import MentionMirror from '#lib/components/composer/mention-mirror.svelte';
	import RecipientPicker from '#lib/components/factory/room/recipient-picker.svelte';
	import { TriggerMenu } from '#lib/components/trigger-menu/menu-state.svelte.js';
	import TriggerMenuList from '#lib/components/trigger-menu/trigger-menu.svelte';
	import {
		composer_scope,
		type PickMember,
	} from '#lib/factory/teams.js';
	import {
		mentioned_members,
		with_new_mentions,
	} from '#lib/mentions/mentions.js';
	import { room_menu_copy } from '#lib/messaging.js';
	import {
		member_groups,
		member_handles,
		room_command_groups,
		type RoomOption,
	} from '#lib/mentions/room-menu.js';
	import type { ShapeTeam } from '@werkerai/rules';
	import { Textarea } from '@werkerai/ui/textarea';
	import { tick, untrack, type Snippet } from 'svelte';
	import type { HTMLFormAttributes } from 'svelte/elements';

	let {
		id,
		label,
		placeholder,
		members,
		teams = [],
		room_team_id = null,
		message = $bindable(''),
		recipients = $bindable([]),
		textarea = $bindable(null),
		locked = false,
		disabled = false,
		can_submit,
		stop = false,
		oncommand,
		menu_side = 'bottom',
		describedby,
		form,
		notes,
		before_picker,
		submit,
	}: {
		id: string;
		/** What the text box is called, for screen readers. */
		label: string;
		placeholder: string;
		members: readonly PickMember[];
		teams?: readonly ShapeTeam[];
		/** The room's team; null for the leads' room. */
		room_team_id?: string | null;
		message?: string;
		recipients?: string[];
		textarea?: HTMLTextAreaElement | null;
		/** Once sent, until it opens: the text stays, read only. */
		locked?: boolean;
		/** While sending: the text box is off. */
		disabled?: boolean;
		/** Enter sends only when this holds. */
		can_submit: boolean;
		/** Whether `/stop` is offered. */
		stop?: boolean;
		/** A `/status` or `/stop` picked from the menu, once out of the text. */
		oncommand: (
			action: 'status' | 'stop',
			lead: PickMember | undefined,
		) => void;
		menu_side?: 'top' | 'bottom';
		describedby?: string | undefined;
		/** The form's own attributes: its submit handler, label, busy. */
		form: HTMLFormAttributes;
		/** Said under the text box: why it waits, what failed. */
		notes?: Snippet;
		before_picker?: Snippet;
		/** The send button. */
		submit: Snippet;
	} = $props();

	const scope = $derived(
		composer_scope(teams, members, room_team_id),
	);

	let mentioned: string[] = [];

	/** Typing @name addresses that member, as ticking it would. */
	export function sync_mentions(reset = false) {
		if (reset) mentioned = [];

		const now = mentioned_members(message, members, scope);

		recipients = with_new_mentions(
			recipients,
			mentioned,
			now,
			members,
		);
		mentioned = now;
	}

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
		room_command_groups({ status: !!lead, stop }),
	);

	const menu = new TriggerMenu<RoomOption>({
		id: untrack(() => id),
		groups: (kind) => (kind === 'mention' ? mentions : commands),
		pick: (option) => {
			if (option.action === 'mention') return `@${option.handle}`;

			const action = option.action;

			// Carried out once the command is out of the text box.
			void tick().then(() => oncommand(action, lead));

			return '';
		},
		write: (text) => {
			message = text;
			sync_mentions();
		},
		element: () => textarea,
	});

	// With the menu open, Enter picks from it instead of sending.
	function on_keydown(event: KeyboardEvent) {
		if (menu.keydown(event)) return;

		if (event.key !== 'Enter' || event.shiftKey || event.isComposing)
			return;
		event.preventDefault();

		if (can_submit) textarea?.form?.requestSubmit();
	}
</script>

<form
	novalidate
	{...form}
	class="rounded-xl border bg-card shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
>
	<label class="sr-only" for={id}>{label}</label>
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
			readonly={locked}
			{disabled}
			{placeholder}
			aria-describedby={describedby}
			class="relative max-h-80 min-h-24 resize-none scrollbar-gutter-stable rounded-none border-0 bg-transparent px-4 pt-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
			onkeydown={on_keydown}
			onscroll={(event) =>
				(scroll_top = event.currentTarget.scrollTop)
			}
			oninput={() => {
				menu.sync();
				sync_mentions();
			}}
			onkeyup={() => menu.sync()}
			onclick={() => menu.sync()}
			onblur={() => menu.close()}
		/>
		<TriggerMenuList
			{menu}
			side={menu_side}
			label={
				menu.kind === 'command'
					? room_menu_copy.command_menu
					: room_menu_copy.mention_menu
			}
		/>
	</div>
	{@render notes?.()}
	<div class="flex flex-wrap items-center gap-2 px-3 pb-3">
		{@render before_picker?.()}
		<RecipientPicker
			{members}
			{teams}
			value={recipients}
			onchange={(value) => (recipients = value)}
			disabled={locked || disabled}
			onclose={() => textarea?.focus()}
		/>
		{@render submit()}
	</div>
</form>
