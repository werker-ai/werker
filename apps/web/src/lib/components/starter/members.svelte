<!-- A starter's team: each member as a card marked as in the factory chat, edited in a sheet; members added, removed, moved, or made the lead. Each change is saved whole and checked against a starter's rules on the server. -->
<script lang="ts">
	import type { MemberMark as Mark } from '#lib/factory/marks.js';
	import type { MemberInput } from '#lib/factory/starter.js';
	import {
		add_member,
		make_lead,
		move_member,
		remove_member,
	} from '#lib/factory/team.js';
	import {
		starters_copy as copy,
		teams_copy,
	} from '#lib/messaging.js';
	import { trace_enter } from '#lib/motion.js';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import type {
		FactoryStarterMember,
		RunModel,
	} from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as DropdownMenu from '@werkerai/ui/dropdown-menu';
	import * as Sheet from '@werkerai/ui/sheet';
	import { flip } from 'svelte/animate';
	import { prefersReducedMotion } from 'svelte/motion';
	import MemberCard from './member-card.svelte';
	import MemberEditor from './member-editor.svelte';

	let {
		members,
		marks,
		models,
		tools,
		prompt,
		preset,
		editable,
		save,
		change_team,
	}: {
		members: readonly FactoryStarterMember[];
		marks: readonly Mark[];
		models: readonly RunModel[];
		/** The member tools the workspace has. */
		tools: readonly string[];
		/** The conversation prompt a member of this team is given. */
		prompt: string;
		/** What an added member starts as: the specialist preset. */
		preset: Omit<FactoryStarterMember, 'role'>;
		editable: boolean;
		/** Saves the member at `index`. */
		save: (index: number, input: MemberInput) => Promise<void>;
		/** Saves the team as given, with what changed in a few words. */
		change_team: (
			members: FactoryStarterMember[],
			reason: string,
		) => Promise<void>;
	} = $props();

	/** The place of the member being edited, while the sheet is open. */
	let editing = $state<number>();

	const member = $derived(
		editing === undefined ? undefined : members[editing],
	);

	const specialists = $derived(
		members.filter((each) => each.role === 'member').length,
	);

	function add() {
		const next = add_member(members, preset);

		return change_team(
			next,
			teams_copy.added(next.at(-1)?.name ?? preset.name),
		);
	}
</script>

<section class="grid gap-2" aria-label={copy.members}>
	<div class="flex flex-wrap items-center justify-between gap-2">
		<h2 class="text-sm font-medium">{copy.members}</h2>
		{#if editable}
			<Button type="button" size="sm" variant="outline" onclick={add}>
				<PlusIcon />{teams_copy.add_member}
			</Button>
		{/if}
	</div>
	<p class="text-xs text-muted-foreground">{teams_copy.team_rules}</p>
	<ul class="grid gap-2 sm:grid-cols-2">
		{#each members as item, index (`${item.role}:${item.name}`)}
			<li
				class="min-w-0"
				in:trace_enter
				animate:flip={{
					duration: prefersReducedMotion.current ? 0 : 220,
				}}
			>
				<MemberCard member={item} mark={marks[index]} {models}>
					{#snippet actions()}
						{#if editable}
							<Button
								type="button"
								variant="ghost"
								size="sm"
								class="text-muted-foreground"
								aria-label={copy.edit_member(item.name)}
								onclick={() => (editing = index)}
							>
								<PencilIcon />{copy.edit}
							</Button>
							<DropdownMenu.Root>
								<DropdownMenu.Trigger>
									{#snippet child({ props })}
										<Button
											{...props}
											variant="ghost"
											size="icon-sm"
											aria-label={teams_copy.member_actions(
												item.name,
											)}
										>
											<EllipsisIcon />
										</Button>
									{/snippet}
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="end">
									<DropdownMenu.Item
										disabled={item.role === 'lead'}
										onSelect={() =>
											change_team(
												make_lead(members, index),
												teams_copy.made_lead(item.name),
											)}
									>
										{teams_copy.make_lead}
									</DropdownMenu.Item>
									<DropdownMenu.Item
										disabled={item.role === 'lead' ||
											members[index - 1]?.role !== 'member'}
										onSelect={() =>
											change_team(
												move_member(members, index, -1),
												teams_copy.moved(item.name),
											)}
									>
										{teams_copy.move_up}
									</DropdownMenu.Item>
									<DropdownMenu.Item
										disabled={item.role === 'lead' ||
											index === members.length - 1}
										onSelect={() =>
											change_team(
												move_member(members, index, 1),
												teams_copy.moved(item.name),
											)}
									>
										{teams_copy.move_down}
									</DropdownMenu.Item>
									<DropdownMenu.Separator />
									<DropdownMenu.Item
										variant="destructive"
										disabled={item.role === 'lead' ||
											specialists <= 1}
										onSelect={() =>
											change_team(
												remove_member(members, index),
												teams_copy.removed(item.name),
											)}
									>
										{teams_copy.remove}
									</DropdownMenu.Item>
								</DropdownMenu.Content>
							</DropdownMenu.Root>
						{/if}
					{/snippet}
				</MemberCard>
			</li>
		{/each}
	</ul>
</section>

<Sheet.Root
	bind:open={
		() => editing !== undefined,
		(open) => {
			if (!open) editing = undefined;
		}
	}
>
	<Sheet.Content class="w-full gap-0 sm:max-w-xl">
		<Sheet.Header class="border-b pe-12">
			<Sheet.Title
				>{copy.edit_member_title(member?.name ?? '')}</Sheet.Title
			>
			<Sheet.Description
				>{copy.edit_member_description}</Sheet.Description
			>
		</Sheet.Header>
		<div class="min-h-0 flex-1 overflow-y-auto p-4">
			{#if member && editing !== undefined}
				{@const index = editing}
				{#key index}
					<MemberEditor
						{member}
						{models}
						{tools}
						{prompt}
						save={async (input) => {
							await save(index, input);
							editing = undefined;
						}}
						cancel={() => (editing = undefined)}
					/>
				{/key}
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>
