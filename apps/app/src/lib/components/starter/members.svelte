<!-- A starter's or a factory's teams on the team board, each member edited in a sheet. A board change is saved whole and checked against the rules on the server; a factory's member is removed on its own, after a confirm. -->
<script lang="ts">
	import Board from '#lib/components/teams/board.svelte';
	import type {
		BoardKind,
		BoardMember,
		BoardPresets,
		Board as TeamBoard,
	} from '#lib/factory/board/types.js';
	import type { MemberInput } from '#lib/factory/starter.js';
	import {
		starters_copy as copy,
		team_page_copy,
	} from '#lib/messaging.js';
	import type { RunModel } from '@werkerai/domain';
	import * as AlertDialog from '@werkerai/ui/alert-dialog';
	import { Button } from '@werkerai/ui/button';
	import * as Sheet from '@werkerai/ui/sheet';
	import MemberEditor from './member-editor.svelte';

	let {
		board,
		kind,
		models,
		tools,
		prompt,
		presets,
		editable,
		save,
		change_team,
		remove,
	}: {
		board: TeamBoard;
		kind: BoardKind;
		models: readonly RunModel[];
		/** The member tools the workspace has. */
		tools: readonly string[];
		/** The conversation prompt a member of this team is given. */
		prompt: string;
		/** What an added lead and member start as: the default team's lead and first specialist. */
		presets: BoardPresets;
		editable: boolean;
		/** Saves one member's fields. */
		save: (member: BoardMember, input: MemberInput) => Promise<void>;
		/** Saves the board as given, with what changed in a few words. */
		change_team: (next: TeamBoard, reason: string) => Promise<void>;
		/** Removes a factory's member; its messages stay. */
		remove?: ((member: BoardMember) => Promise<void>) | undefined;
	} = $props();

	/** The key of the member being edited, while the sheet is open. */
	let editing = $state<string>();

	const member = $derived(
		board.members.find((each) => each.key === editing),
	);

	/** The member asked about in the remove confirm. */
	let removing = $state<BoardMember>();
	let remove_failure = $state('');
	let remove_pending = $state(false);

	async function confirm_remove() {
		if (!removing || !remove) return;

		remove_pending = true;
		remove_failure = '';

		try {
			await remove(removing);
			removing = undefined;
		} catch (error) {
			remove_failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			remove_pending = false;
		}
	}
</script>

<Board
	{board}
	{kind}
	{models}
	{presets}
	{editable}
	change={change_team}
	edit={(chosen) => (editing = chosen.key)}
	remove={
		remove
			? (chosen) => {
					remove_failure = '';
					removing = chosen;
				}
			: undefined
	}
/>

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
			<Sheet.Title>
				{copy.edit_member_title(member?.name ?? '')}
			</Sheet.Title>
			<Sheet.Description>
				{kind === 'starter'
					? copy.edit_member_description
					: team_page_copy.edit_member_description}
			</Sheet.Description>
		</Sheet.Header>
		<div class="min-h-0 flex-1 overflow-y-auto p-4">
			{#if member}
				{const chosen = $derived(member)}
				{#key chosen.key}
					<MemberEditor
						member={chosen}
						{models}
						{tools}
						{prompt}
						save={async (input) => {
							await save(chosen, input);
							editing = undefined;
						}}
						cancel={() => (editing = undefined)}
					/>
				{/key}
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>

<AlertDialog.Root
	bind:open={
		() => removing !== undefined,
		(open) => {
			if (!open) removing = undefined;
		}
	}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{team_page_copy.remove_member_title(removing?.name ?? '')}
			</AlertDialog.Title>
			<AlertDialog.Description>
				{team_page_copy.remove_member_description}
			</AlertDialog.Description>
		</AlertDialog.Header>
		{#if remove_failure}
			<p role="alert" class="text-sm text-destructive">
				{remove_failure}
			</p>
		{/if}
		<AlertDialog.Footer>
			<AlertDialog.Cancel>{copy.cancel}</AlertDialog.Cancel>
			<Button
				type="button"
				variant="destructive"
				disabled={remove_pending}
				onclick={confirm_remove}
			>
				{team_page_copy.remove_member}
			</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
