<!-- One team on the board: its name and purpose (changed in a popover), its lead first, then its members, where a dragged member can be dropped, and Add member. With one team (`plain`) only the cards, the factory lead first, as a starter's members always looked. -->
<script lang="ts">
	import {
		add_member,
		can_remove_team,
		edit_team,
		lead_joins,
		remove_team,
		team_full,
		team_view,
	} from '#lib/factory/board/ops.js';
	import type { BoardTeam } from '#lib/factory/board/types.js';
	import { team_tone } from '#lib/factory/marks.js';
	import {
		team_board_copy as copy,
		teams_copy,
	} from '#lib/messaging.js';
	import { trace_enter } from '#lib/motion.js';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { factory_max_team_members } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as DropdownMenu from '@werkerai/ui/dropdown-menu';
	import * as Popover from '@werkerai/ui/popover';
	import { flip } from 'svelte/animate';
	import { prefersReducedMotion } from 'svelte/motion';
	import { get_board } from './board-state.svelte.ts';
	import MemberTile from './member-tile.svelte';
	import TeamForm from './team-form.svelte';

	let {
		team,
		position,
		plain = false,
	}: {
		team: BoardTeam;
		position: number;
		plain?: boolean;
	} = $props();

	const ctx = get_board();
	const board = $derived(ctx.board);
	const editable = $derived(ctx.props.editable);
	const view = $derived(team_view(board, team.key));
	const full = $derived(team_full(board, team.key));
	const tone = $derived(team_tone(position));
	const kind = $derived(ctx.props.kind);
	const removable = $derived(can_remove_team(board, team.key, kind));
	let editing = $state(false);
	let list = $state<HTMLElement>();

	// Where a dragged member would go: before this team's member at `at`.
	const drop_at = $derived(
		ctx.picked?.team === team.key ? ctx.picked.at : undefined,
	);

	// The member the slot comes before; undefined: after the last.
	const slot_before = $derived(
		view.members.filter((member) => member.key !== ctx.picked?.key)[
			drop_at ?? 0
		]?.key,
	);

	const remove_hint = $derived.by(() => {
		if (kind === 'starter') return copy.remove_team_hint;

		if (!removable) return copy.remove_team_members;

		return copy.remove_team_lead_joins(
			view.lead?.name ?? '',
			lead_joins(board, team.key)?.name ?? '',
		);
	});

	/** The place under the pointer: before the first card it is above. */
	function place_at(event: DragEvent) {
		const cards = [...(list?.querySelectorAll('[data-place]') ?? [])];

		const index = cards.findIndex((card) => {
			const box = card.getBoundingClientRect();

			return (
				event.clientY < box.top ||
				(event.clientY < box.bottom &&
					event.clientX < box.left + box.width / 2)
			);
		});

		return index < 0 ? cards.length : index;
	}

	function dragover(event: DragEvent) {
		if (!ctx.dragging) return;

		if (ctx.over(team.key, place_at(event))) event.preventDefault();
	}

	function add() {
		const next = add_member(
			board,
			team.key,
			ctx.props.presets.member,
		);

		const added = next.members.find(
			(member) =>
				!board.members.some((each) => each.key === member.key),
		);

		return ctx.save(next, teams_copy.added(added?.name ?? ''));
	}

	function rename(next: { name: string; purpose: string }) {
		editing = false;

		const reason =
			next.name.trim() === team.name
				? copy.purpose_changed(team.name)
				: copy.renamed_team(team.name, next.name.trim());

		return ctx.save(edit_team(board, team.key, next), reason);
	}
</script>

{#snippet drop_slot()}
	<div
		class="grid min-h-16 place-items-center rounded-xl border-2 border-dashed border-ring/60 text-xs text-muted-foreground"
		aria-hidden="true"
	>
		{copy.drop_here}
	</div>
{/snippet}

<section
	class={[
		'grid min-w-0 content-start gap-3',
		!plain && ['w-76 shrink-0 rounded-xl border p-3', tone.bubble],
	]}
	aria-label={plain ? undefined : copy.team_label(team.name)}
	ondragover={dragover}
	ondrop={(event) => {
		event.preventDefault();
		void ctx.drop();
	}}
>
	{#if !plain}
		<header class="grid gap-1">
			<div class="flex min-w-0 items-center gap-2">
				<Popover.Root bind:open={editing}>
					<Popover.Trigger disabled={!editable}>
						{#snippet child({ props })}
							<button
								{...props}
								type="button"
								class={[
									'min-w-0 truncate rounded text-sm font-semibold',
									tone.text,
								]}
								aria-label={copy.rename(team.name)}
							>
								{team.name}
							</button>
						{/snippet}
					</Popover.Trigger>
					<Popover.Content class="w-80">
						{#if editing}
							<TeamForm
								value={team}
								label={copy.save}
								submit={rename}
								cancel={() => (editing = false)}
							/>
						{/if}
					</Popover.Content>
				</Popover.Root>
				<span class="ms-auto text-xs text-muted-foreground">
					{copy.members_count(view.members.length + 1)}
				</span>
				{#if editable}
					<DropdownMenu.Root>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}
								<Button
									{...props}
									variant="ghost"
									size="icon-sm"
									aria-label={copy.team_actions(team.name)}
								>
									<EllipsisIcon />
								</Button>
							{/snippet}
						</DropdownMenu.Trigger>
						<DropdownMenu.Content align="end" class="max-w-72">
							<DropdownMenu.Item onSelect={() => (editing = true)}>
								{copy.rename(team.name)}
							</DropdownMenu.Item>
							<DropdownMenu.Separator />
							<DropdownMenu.Item
								variant="destructive"
								disabled={!removable}
								onSelect={() =>
									ctx.save(
										remove_team(board, team.key, kind),
										copy.removed_team(team.name),
									)}
							>
								{copy.remove_team}
							</DropdownMenu.Item>
							<p class="px-2 pb-1.5 text-xs text-muted-foreground">
								{remove_hint}
							</p>
						</DropdownMenu.Content>
					</DropdownMenu.Root>
				{/if}
			</div>
			<p class="line-clamp-2 text-xs text-muted-foreground">
				{team.purpose || copy.no_purpose}
			</p>
		</header>
	{/if}
	<ul
		bind:this={list}
		class={['grid gap-2', plain && 'sm:grid-cols-2']}
	>
		{#if view.lead}
			<li class="min-w-0">
				<MemberTile
					member={view.lead}
					role_label={plain ? teams_copy.lead : copy.lead}
				/>
			</li>
		{/if}
		{#each view.members as member (member.key)}
			{@const moving = ctx.picked?.key === member.key}
			<li
				class="grid min-w-0 gap-2"
				data-place={moving ? undefined : ''}
				in:trace_enter
				animate:flip={{
					duration: prefersReducedMotion.current ? 0 : 220,
				}}
			>
				{#if drop_at !== undefined && slot_before === member.key}
					{@render drop_slot()}
				{/if}
				<div class={[moving && 'opacity-50']}>
					<MemberTile
						{member}
						role_label={plain ? teams_copy.member : ''}
					/>
				</div>
			</li>
		{/each}
		{#if drop_at !== undefined && slot_before === undefined}
			<li>{@render drop_slot()}</li>
		{/if}
	</ul>
	{#if editable && !plain}
		<Button
			type="button"
			variant="outline"
			size="sm"
			class="border-dashed bg-transparent"
			disabled={full}
			onclick={add}
		>
			<PlusIcon />{copy.add_member}
		</Button>
		{#if full}
			<p class="text-xs text-muted-foreground">
				{copy.team_full(team.name, factory_max_team_members)}
			</p>
		{/if}
	{/if}
</section>
