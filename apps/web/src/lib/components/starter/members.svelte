<!-- A starter's teams on the team board, each member edited in a sheet. Each change is saved whole and checked against a starter's rules on the server. -->
<script lang="ts">
	import Board from '#lib/components/teams/board.svelte';
	import {
		starter_board,
		starter_plan,
	} from '#lib/factory/board/convert.js';
	import type { BoardPresets } from '#lib/factory/board/types.js';
	import type { MemberInput } from '#lib/factory/starter.js';
	import { starters_copy as copy } from '#lib/messaging.js';
	import type {
		FactoryStarterContent,
		RunModel,
	} from '@werkerai/domain';
	import * as Sheet from '@werkerai/ui/sheet';
	import MemberEditor from './member-editor.svelte';

	let {
		teams,
		members,
		models,
		tools,
		prompt,
		presets,
		editable,
		save,
		change_team,
	}: {
		teams: FactoryStarterContent['teams'];
		members: FactoryStarterContent['members'];
		models: readonly RunModel[];
		/** The member tools the workspace has. */
		tools: readonly string[];
		/** The conversation prompt a member of this team is given. */
		prompt: string;
		/** What an added lead and member start as: the role presets. */
		presets: BoardPresets;
		editable: boolean;
		/** Saves the member at `index`. */
		save: (index: number, input: MemberInput) => Promise<void>;
		/** Saves the teams as given, with what changed in a few words. */
		change_team: (
			content: Pick<FactoryStarterContent, 'teams' | 'members'>,
			reason: string,
		) => Promise<void>;
	} = $props();

	const board = $derived(starter_board(teams, members));

	/** The place of the member being edited, while the sheet is open. */
	let editing = $state<number>();

	const member = $derived(
		editing === undefined ? undefined : members[editing],
	);
</script>

<Board
	{board}
	kind="starter"
	{models}
	{presets}
	{editable}
	change={(next, reason) => change_team(starter_plan(next), reason)}
	edit={(chosen) => {
		const index = members.findIndex(
			(each) => each.name === chosen.name,
		);

		if (index >= 0) editing = index;
	}}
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
