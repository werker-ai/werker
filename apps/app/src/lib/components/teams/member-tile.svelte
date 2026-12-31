<!-- One member on the team board: its card with a drag handle (a member only), Edit, and a menu to make it a lead, move it to another team or place, or remove it. -->
<script lang="ts">
	import MemberCard from '#lib/components/starter/member-card.svelte';
	import {
		make_team_lead,
		move_member,
		remove_member,
		team_full,
		team_view,
	} from '#lib/factory/board/ops.js';
	import type { BoardMember } from '#lib/factory/board/types.js';
	import {
		team_board_copy as copy,
		starters_copy,
		teams_copy,
	} from '#lib/messaging.js';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import { Button } from '@werkerai/ui/button';
	import * as DropdownMenu from '@werkerai/ui/dropdown-menu';
	import { get_board } from './board-state.svelte.ts';

	let {
		member,
		role_label,
	}: { member: BoardMember; role_label: string } = $props();

	const ctx = get_board();
	const board = $derived(ctx.board);
	const editable = $derived(ctx.props.editable);
	const movable = $derived(editable && member.role === 'member');
	const team = $derived(member.team ?? board.teams[0]?.key ?? '');

	const place = $derived(
		team_view(board, team).members.indexOf(member),
	);

	const mates = $derived(team_view(board, team).members.length);
	const picked = $derived(ctx.picked?.key === member.key);

	// A lead's menu only matters with one team, where it can be changed.
	const menu = $derived(
		editable && (member.role === 'member' || !ctx.several),
	);

	const others = $derived(
		board.teams.filter((each) => each.key !== member.team),
	);

	function make_lead() {
		const reason = ctx.several
			? copy.made_team_lead(member.name, ctx.team_name(team))
			: teams_copy.made_lead(member.name);

		return ctx.save(make_team_lead(board, member.key), reason);
	}

	const move_by = (by: -1 | 1) =>
		ctx.save(
			move_member(board, member.key, team, place + by),
			teams_copy.moved(member.name),
		);
</script>

<MemberCard
	{member}
	mark={ctx.marks.get(member.key)}
	models={ctx.props.models}
	{role_label}
>
	{#snippet handle()}
		{#if movable}
			<button
				type="button"
				id={ctx.handle_id(member.key)}
				class={[
					'-ms-1 flex size-6 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
					picked && 'bg-muted ring-2 ring-ring',
				]}
				aria-label={copy.drag(member.name)}
				aria-pressed={picked}
				aria-describedby="{ctx.id}-hint"
				draggable="true"
				ondragstart={(event) => {
					ctx.start(member.key, true);
					event.dataTransfer?.setData('text/plain', member.key);

					if (event.dataTransfer)
						event.dataTransfer.effectAllowed = 'move';

					const card = event.currentTarget.closest('article');

					if (card) event.dataTransfer?.setDragImage(card, 16, 16);
				}}
				ondragend={() => {
					if (ctx.dragging) ctx.cancel(true);
				}}
				onkeydown={(event) => ctx.keydown(event, member.key)}
				onblur={() => {
					if (picked && !ctx.dragging) ctx.cancel();
				}}
			>
				<GripVerticalIcon class="size-4" />
			</button>
		{/if}
	{/snippet}
	{#snippet actions()}
		{#if editable && ctx.props.edit}
			{const edit = $derived(ctx.props.edit)}
			<!-- In a team column the icon alone leaves room for the name. -->
			<Button
				type="button"
				variant="ghost"
				size={ctx.several ? 'icon-sm' : 'sm'}
				class="text-muted-foreground"
				aria-label={starters_copy.edit_member(member.name)}
				onclick={() => edit(member)}
			>
				<PencilIcon />{#if !ctx.several}{teams_copy.edit}{/if}
			</Button>
		{/if}
		{#if menu}
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-sm"
							aria-label={teams_copy.member_actions(member.name)}
						>
							<EllipsisIcon />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end">
					<DropdownMenu.Item
						disabled={member.role !== 'member'}
						onSelect={make_lead}
					>
						{ctx.several ? copy.make_lead_team : teams_copy.make_lead}
					</DropdownMenu.Item>
					{#if ctx.several && member.role === 'member'}
						<DropdownMenu.Sub>
							<DropdownMenu.SubTrigger>
								{copy.move_to}
							</DropdownMenu.SubTrigger>
							<DropdownMenu.SubContent>
								{#each others as other (other.key)}
									<DropdownMenu.Item
										disabled={team_full(board, other.key)}
										onSelect={() =>
											ctx.save(
												move_member(board, member.key, other.key, 99),
												copy.moved_to(member.name, other.name),
											)
										}
									>
										{other.name}
									</DropdownMenu.Item>
								{/each}
							</DropdownMenu.SubContent>
						</DropdownMenu.Sub>
					{/if}
					<DropdownMenu.Item
						disabled={member.role !== 'member' || place <= 0}
						onSelect={() => move_by(-1)}
					>
						{teams_copy.move_up}
					</DropdownMenu.Item>
					<DropdownMenu.Item
						disabled={member.role !== 'member' || place >= mates - 1}
						onSelect={() => move_by(1)}
					>
						{teams_copy.move_down}
					</DropdownMenu.Item>
					{#if ctx.props.kind === 'starter' || ctx.props.remove}
						{const remove = $derived(ctx.props.remove)}
						<DropdownMenu.Separator />
						<DropdownMenu.Item
							variant="destructive"
							disabled={
								member.role !== 'member' ||
								(!ctx.several && mates <= 1)
							}
							onSelect={() =>
								remove
									? remove(member)
									: ctx.save(
											remove_member(board, member.key),
											teams_copy.removed(member.name),
										)
							}
						>
							{teams_copy.remove}
						</DropdownMenu.Item>
					{/if}
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/if}
	{/snippet}
</MemberCard>
