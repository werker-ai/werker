<!-- "Add team": the board's last column, or a button beside Add member while there is one team. A new team is created with its lead; at the most teams it is disabled and says why. -->
<script lang="ts">
	import {
		add_team,
		free_team_name,
		teams_full,
	} from '#lib/factory/board/ops.js';
	import { team_board_copy as copy } from '#lib/messaging.js';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { factory_max_teams } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Popover from '@werkerai/ui/popover';
	import { get_board } from './board-state.svelte.ts';
	import TeamForm from './team-form.svelte';

	let { column = false }: { column?: boolean } = $props();

	const ctx = get_board();
	let open = $state(false);
	const full = $derived(teams_full(ctx.board));
</script>

<div
	class={[
		'grid content-start gap-1',
		column &&
			'w-60 shrink-0 rounded-xl border border-dashed p-4 text-center',
	]}
>
	<Popover.Root bind:open>
		<Popover.Trigger disabled={full}>
			{#snippet child({ props })}
				<Button
					{...props}
					type="button"
					size="sm"
					variant={column ? 'ghost' : 'outline'}
				>
					<PlusIcon />{copy.add_team}
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-80">
			{#if open}
				<TeamForm
					value={{
						name: free_team_name(ctx.board, copy.new_team_name),
						purpose: '',
					}}
					label={copy.add_team_confirm}
					cancel={() => (open = false)}
					submit={(team) => {
						open = false;
						void ctx.save(
							add_team(ctx.board, team, ctx.props.presets.lead),
							copy.added_team(team.name.trim()),
						);
					}}
				/>
			{/if}
		</Popover.Content>
	</Popover.Root>
	{#if column}
		<p class="text-xs text-muted-foreground">
			{full
				? copy.add_team_full(factory_max_teams)
				: copy.add_team_hint}
		</p>
	{:else if full}
		<p class="text-xs text-muted-foreground">
			{copy.add_team_full(factory_max_teams)}
		</p>
	{/if}
</div>
