<script lang="ts">
	import { member_marks } from '#lib/factory/marks.js';
	import { factory_threads_copy } from '#lib/messaging.js';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { Button } from '@werkerai/ui/button';
	import { Checkbox } from '@werkerai/ui/checkbox';
	import * as Popover from '@werkerai/ui/popover';
	import MemberMark from './member-mark.svelte';

	let {
		members,
		value,
		onchange,
		disabled = false,
		onclose,
	}: {
		members: readonly { id: string; name: string }[];
		/** Agent IDs of the members the message addresses. */
		value: readonly string[];
		onchange: (value: string[]) => void;
		disabled?: boolean;
		/** Where focus goes on close; by default back to the trigger. */
		onclose?: () => void;
	} = $props();

	const id = $props.id();

	// The same marks and colours as the room's messages: members come
	// in the team's order, the lead first.
	const marks = $derived(
		member_marks(
			members.map((member) => ({
				agent_id: member.id,
				name: member.name,
			})),
		),
	);

	const everyone = $derived(
		members.length > 1 &&
			members.every((member) => value.includes(member.id)),
	);

	const summary = $derived.by(() => {
		if (everyone) return factory_threads_copy.everyone;

		const names = members
			.filter((member) => value.includes(member.id))
			.map((member) => member.name);

		return names.length
			? names.join(', ')
			: factory_threads_copy.choose_recipient;
	});

	// Keeps the team's order whatever order members were ticked in.
	const toggled = (member_id: string, checked: boolean) =>
		members
			.map((member) => member.id)
			.filter((item) =>
				item === member_id ? checked : value.includes(item),
			);
</script>

<Popover.Root>
	<Popover.Trigger {disabled}>
		{#snippet child({ props })}
			<Button
				variant="ghost"
				size="sm"
				class="max-w-64 min-w-0 text-muted-foreground"
				aria-label={`${factory_threads_copy.to}: ${summary}`}
				{...props}
			>
				<span class="truncate">
					{factory_threads_copy.to}: {summary}
				</span>
				<ChevronDownIcon class="opacity-50" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		align="start"
		class="grid w-64 gap-3 text-sm"
		onCloseAutoFocus={(event) => {
			if (!onclose) return;
			event.preventDefault();
			onclose();
		}}
	>
		<p class="text-muted-foreground">
			{factory_threads_copy.recipients_hint}
		</p>
		<div class="grid gap-2">
			{#each members as member (member.id)}
				<div class="flex items-center gap-2">
					<Checkbox
						id="{id}-{member.id}"
						checked={value.includes(member.id)}
						onCheckedChange={(checked) =>
							onchange(toggled(member.id, checked))}
					/>
					<label
						class="flex min-w-0 items-center gap-1.5"
						for="{id}-{member.id}"
					>
						<MemberMark member={marks.get(member.id)} size="sm" />
						<span
							class={['truncate', marks.get(member.id)?.tone.text]}
						>
							{member.name}
						</span>
					</label>
				</div>
			{/each}
		</div>
		{#if members.length > 1}
			<Button
				type="button"
				variant="outline"
				size="sm"
				class="justify-self-start"
				onclick={() =>
					onchange(
						everyone ? [] : members.map((member) => member.id),
					)}
			>
				{everyone
					? factory_threads_copy.clear_recipients
					: factory_threads_copy.everyone}
			</Button>
		{/if}
	</Popover.Content>
</Popover.Root>
