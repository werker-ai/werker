<script lang="ts">
	import { member_marks } from '#lib/factory/marks.js';
	import {
		addressed_team,
		shape_of,
		team_groups,
		type PickMember,
	} from '#lib/factory/teams.js';
	import {
		factory_threads_copy,
		team_rooms_copy,
	} from '#lib/messaging.js';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { has_teams, type ShapeTeam } from '@werkerai/rules';
	import { Button } from '@werkerai/ui/button';
	import { Checkbox } from '@werkerai/ui/checkbox';
	import * as Popover from '@werkerai/ui/popover';
	import MemberMark from '../member-mark.svelte';

	let {
		members,
		value,
		onchange,
		disabled = false,
		onclose,
		teams = [],
	}: {
		members: readonly PickMember[];
		/** Agent IDs of the members the message addresses. */
		value: readonly string[];
		onchange: (value: string[]) => void;
		disabled?: boolean;
		/** Where focus goes on close; by default back to the trigger. */
		onclose?: () => void;
		/** The factory's teams; with two or more, members by team. */
		teams?: readonly ShapeTeam[];
	} = $props();

	const shape = $derived(shape_of(teams, members));

	// With teams, a heading per team; with one, the members as they are.
	const groups = $derived(
		has_teams(shape)
			? team_groups(shape, team_rooms_copy.factory_row).map(
					(group) => ({
						name: group.name,
						ids: group.members.map((member) => member.agent_id),
					}),
				)
			: [{ name: '', ids: members.map((member) => member.id) }],
	);

	const by_id = $derived(
		new Map(members.map((member) => [member.id, member])),
	);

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

		const team = addressed_team(shape, value);

		if (team) return team_rooms_copy.via(team.name, team.lead_name);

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
		class="grid max-h-[min(70svh,36rem)] w-64 gap-3 overflow-y-auto text-sm"
		onCloseAutoFocus={(event) => {
			if (!onclose) return;
			event.preventDefault();
			onclose();
		}}
	>
		<p class="text-muted-foreground">
			{factory_threads_copy.recipients_hint}
		</p>
		{#each groups as group (group.name)}
			<div
				class="grid gap-2"
				role={group.name ? 'group' : undefined}
				aria-label={group.name || undefined}
			>
				{#if group.name}
					<p class="text-xs font-semibold text-muted-foreground">
						{group.name}
					</p>
				{/if}
				{#each group.ids as member_id (member_id)}
					{const member = $derived(by_id.get(member_id))}
					<div class="flex items-center gap-2">
						<Checkbox
							id="{id}-{member_id}"
							checked={value.includes(member_id)}
							onCheckedChange={(checked) =>
								onchange(toggled(member_id, checked))}
						/>
						<label
							class="flex min-w-0 items-center gap-1.5"
							for="{id}-{member_id}"
						>
							<MemberMark member={marks.get(member_id)} size="sm" />
							<span
								class={['truncate', marks.get(member_id)?.tone.text]}
							>
								{member?.name}
							</span>
						</label>
					</div>
				{/each}
			</div>
		{/each}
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
