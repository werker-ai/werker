<!-- A team's page, the same for a saved team and a factory: change it by asking, the team board, room settings and recent changes. A saved team adds Try it, Rename, how its factories have done and the factories that changed since; a factory adds Save as saved team and Update saved team. -->
<script lang="ts">
	import StarterActions from '#lib/components/factory/starter-actions.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import Actions from '#lib/components/starter/actions.svelte';
	import Ask from '#lib/components/starter/ask.svelte';
	import Drift from '#lib/components/starter/drift.svelte';
	import Log from '#lib/components/starter/log.svelte';
	import Members from '#lib/components/starter/members.svelte';
	import Outcomes from '#lib/components/starter/outcomes.svelte';
	import Room from '#lib/components/starter/room.svelte';
	import { board_marks } from '#lib/factory/board/convert.js';
	import { purpose } from '#lib/factory/purpose.js';
	import {
		starters_copy as copy,
		team_page_copy,
	} from '#lib/messaging.js';
	import { goto } from '$app/navigation';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import { Badge } from '@werkerai/ui/badge';
	import { toast } from 'svelte-sonner';
	import type { TeamSource } from './source.ts';

	let { source }: { source: TeamSource } = $props();

	const marks = $derived([...board_marks(source.board).values()]);

	let history_open = $state(false);

	/** Deletes it after the confirm, then goes back to where it was listed. */
	async function remove() {
		const starter = source.kind === 'starter';

		try {
			await source.remove();
			toast.success(
				starter
					? copy.deleted(source.name)
					: team_page_copy.deleted(source.name),
			);
			await goto(starter ? '/factories/teams' : '/factories');
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		}
	}

	const factory_words = {
		ask_label: team_page_copy.ask_label,
		stale: team_page_copy.stale,
		no_changes: team_page_copy.no_changes,
		failed_hint: team_page_copy.failed_hint,
		read_only: team_page_copy.read_only,
		applied: team_page_copy.applied,
	};
</script>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	{#if source.kind === 'starter'}
		<div class="flex flex-wrap items-center gap-3">
			<a
				href="/factories/teams"
				class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
			>
				<ChevronLeftIcon class="size-4" />{copy.back}
			</a>
			<Badge variant="secondary">{team_page_copy.saved_team}</Badge>
		</div>
	{/if}
	<PageHeader
		title={source.kind === 'starter'
			? source.name
			: team_page_copy.factory_title}
		description={source.kind === 'starter'
			? purpose(source.description).line
			: source.name}
		one_line
	>
		{#snippet actions()}
			<Actions
				starter={source}
				kind={source.kind === 'starter'
					? 'factory_starter'
					: 'factory'}
				editable={source.editable}
				deletable={source.deletable}
				bind:history_open
				try_href={source.kind === 'starter'
					? `/factories?new&starter=${encodeURIComponent(source.id)}`
					: undefined}
				rename={source.kind === 'starter' ? source.rename : undefined}
				{remove}
				remove_words={source.kind === 'factory'
					? {
							title: team_page_copy.delete_title(source.name),
							description: team_page_copy.delete_description,
						}
					: undefined}
			/>
		{/snippet}
	</PageHeader>

	<div
		class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
	>
		<div class="grid min-w-0 gap-6">
			<Ask
				current={source.change}
				members={source.board.members}
				{marks}
				teams={source.board.teams}
				editable={source.editable}
				target={{ kind: source.kind, id: source.id }}
				words={source.kind === 'factory' ? factory_words : {}}
			/>
			<Members
				board={source.board}
				kind={source.kind}
				models={source.models}
				tools={source.tools}
				prompt={source.prompt}
				presets={source.presets}
				editable={source.editable}
				save={source.save_member}
				change_team={source.change_team}
				remove={source.kind === 'factory'
					? source.remove_member
					: undefined}
			/>
			<Room
				value={source.room}
				builtin={source.builtin}
				editable={source.editable}
				save={source.save_room}
				description={source.kind === 'factory'
					? team_page_copy.room_description
					: undefined}
			/>
		</div>
		<aside class="grid min-w-0 gap-6">
			{#if source.kind === 'starter'}
				<section class="grid gap-2" aria-label={copy.outcomes}>
					<h2 class="text-sm font-medium">{copy.outcomes}</h2>
					<div class="rounded-xl border bg-card p-4">
						<Outcomes outcomes={source.outcomes} />
					</div>
				</section>
				<Drift
					drift={source.drift}
					{marks}
					teams={source.board.teams}
					editable={source.editable}
					copy_in={source.copy_in}
				/>
			{:else if source.editable}
				<StarterActions
					starter={source.starter}
					save_as={source.save_as}
					preview={source.preview}
					update={source.update}
				/>
			{/if}
			<Log
				entries={source.history}
				open_history={() => (history_open = true)}
			/>
		</aside>
	</div>
</div>
