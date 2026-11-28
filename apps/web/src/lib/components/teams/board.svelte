<!-- The team board of a starter or a factory: the factory lead on top, one column per team (lead first, then members), and Add team at the end, scrolling sideways in its own box. Members move between teams by their handle, with a pointer or the keyboard, or from their menu. With one team it is the members as cards, as a team always looked. Each change is checked here, then saved whole. -->
<script lang="ts">
	import { add_member } from '#lib/factory/board/ops.js';
	import {
		team_board_copy as copy,
		starters_copy,
		teams_copy,
	} from '#lib/messaging.js';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { factory_lead_of } from '@werkerai/rules';
	import { Button } from '@werkerai/ui/button';
	import AddTeam from './add-team.svelte';
	import {
		BoardState,
		set_board,
		type BoardProps,
	} from './board-state.svelte.ts';
	import MemberTile from './member-tile.svelte';
	import TeamColumn from './team-column.svelte';

	let {
		title = starters_copy.members,
		...props
	}: BoardProps & {
		/** The board's heading. */
		title?: string;
	} = $props();

	const id = $props.id();
	const ctx = set_board(new BoardState(id, () => props));
	const board = $derived(ctx.board);
	const head = $derived(factory_lead_of(board));
	const first = $derived(board.teams[0]);

	function add() {
		if (!first) return;

		const next = add_member(board, first.key, props.presets.member);

		const added = next.members.find(
			(member) =>
				!board.members.some((each) => each.key === member.key),
		);

		return ctx.save(next, teams_copy.added(added?.name ?? ''));
	}
</script>

<section class="grid min-w-0 gap-2" aria-label={title}>
	<div class="flex flex-wrap items-center justify-between gap-2">
		<h2 class="text-sm font-medium">{title}</h2>
		{#if props.editable && !ctx.several}
			<div class="flex flex-wrap items-start gap-2">
				<AddTeam />
				<Button
					type="button"
					size="sm"
					variant="outline"
					onclick={add}
				>
					<PlusIcon />{teams_copy.add_member}
				</Button>
			</div>
		{/if}
	</div>
	<p id="{ctx.id}-hint" class="text-xs text-muted-foreground">
		{ctx.several ? copy.drag_hint : teams_copy.team_rules}
	</p>
	{#if ctx.problem}
		<p role="alert" class="text-sm text-destructive">{ctx.problem}</p>
	{/if}
	<p class="sr-only" aria-live="assertive">{ctx.said}</p>

	{#if !ctx.several && first}
		<TeamColumn team={first} position={0} plain />
	{:else}
		{#if head}
			<div class="grid gap-1">
				<MemberTile member={head} role_label={copy.head} />
			</div>
		{/if}
		<div
			class="-mx-1 overflow-x-auto px-1 pb-2"
			role="region"
			aria-label={copy.board}
			tabindex="-1"
		>
			<div class="flex w-max items-start gap-3">
				{#each board.teams as team, position (team.key)}
					<TeamColumn {team} {position} />
				{/each}
				{#if props.editable}
					<AddTeam column />
				{/if}
			</div>
		</div>
	{/if}
</section>
