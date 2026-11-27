<!-- A factory's Teams page: its teams on the team board, saved whole with `edit_factory_teams`, and asking for the team to be set up again from its brief. Members are never removed here. -->
<script lang="ts">
	import TeamSetupAgain from '#lib/components/factory/team-setup-again.svelte';
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import Board from '#lib/components/teams/board.svelte';
	import {
		get_factory,
		get_factory_presets,
	} from '#lib/factories.remote.js';
	import { set_up_team } from '#lib/factory-team.remote.js';
	import { edit_factory_teams } from '#lib/factory-teams.remote.js';
	import {
		factory_board,
		factory_plan,
		preset_fields,
	} from '#lib/factory/board/convert.js';
	import type { Board as TeamBoard } from '#lib/factory/board/types.js';
	import {
		as_member_tools,
		member_tools,
	} from '#lib/factory/team.js';
	import {
		team_board_copy as copy,
		product,
	} from '#lib/messaging.js';
	import {
		get_capabilities,
		get_run_models,
	} from '#lib/runs.remote.js';
	import { page } from '$app/state';
	import { toast } from 'svelte-sonner';
	import { fromStore } from 'svelte/store';
	import { factory_activity } from '../activity.js';

	const factory_id = $derived(page.params.id ?? '');

	// One await for all, so none waits for another.
	const [factory, presets, models, capabilities] = $derived(
		await Promise.all([
			get_factory(factory_id),
			get_factory_presets(),
			get_run_models(),
			get_capabilities(),
		]),
	);

	const activity = $derived(fromStore(factory_activity(factory_id)));

	const setting_up = $derived(
		activity.current.team?.setup?.status === 'working',
	);

	const editable = $derived(page.data.edit_permissions.agent);
	const tools = $derived(member_tools(capabilities));
	const board = $derived(factory_board(factory));

	// What a new lead and member start as: the role presets, resolved.
	const board_presets = $derived.by(() => {
		const model = models[0]?.id ?? '';

		const preset_of = (role: 'lead' | 'member') =>
			preset_fields(
				presets.find((each) => each.role === role),
				role,
				model,
				tools,
			);

		return { lead: preset_of('lead'), member: preset_of('member') };
	});

	const leads = $derived(
		factory.members.filter((member) => member.role !== 'member')
			.length,
	);

	const summary = $derived(
		copy.page_summary(
			factory.teams.length > 1 ? leads : 1,
			factory.members.length - (factory.teams.length > 1 ? leads : 1),
			factory.teams.length,
		),
	);

	async function change(next: TeamBoard, reason: string) {
		const plan = factory_plan(next);

		try {
			await edit_factory_teams({
				factory_id,
				reason,
				teams: plan.teams,
				members: plan.members.map((member) =>
					member.agent_id === null
						? {
								...member,
								allowed_tools: as_member_tools(member.allowed_tools),
							}
						: member,
				),
			});
			toast.success(copy.saved);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		}
	}
</script>

<svelte:head>
	<title>{copy.page_title} | {factory.name} | {product.name}</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	<PageHeader title={copy.page_title} description={summary}>
		{#snippet actions()}
			<HistorySheet
				type="factory"
				id={factory_id}
				can_restore={editable}
			/>
		{/snippet}
	</PageHeader>

	{#if editable}
		{#key `${factory_id}:${factory.description}`}
			<TeamSetupAgain
				brief={factory.description}
				working={setting_up}
				run={(brief) => set_up_team({ factory_id, brief })}
			/>
		{/key}
	{/if}

	{#key factory_id}
		<Board
			title={factory.name}
			{board}
			kind="factory"
			{models}
			presets={board_presets}
			editable={editable && !setting_up}
			{change}
		/>
	{/key}
</div>
