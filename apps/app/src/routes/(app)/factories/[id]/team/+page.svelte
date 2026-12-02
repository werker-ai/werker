<!-- A factory's Team page: the shared team page, read and saved through the factory remotes. The board is read-only while the team is being fitted to its brief. -->
<script lang="ts">
	import type { FactorySource } from '#lib/components/team-page/source.js';
	import TeamPage from '#lib/components/team-page/team-page.svelte';
	import {
		delete_factory,
		get_builtin_room_settings,
		get_factory,
		rename_factory,
		set_factory_settings,
		update_factory_member,
	} from '#lib/remote/factories.remote.js';
	import {
		get_factory_starters,
		get_starter_copy_preview,
		save_factory_as_starter,
		update_factory_starter,
	} from '#lib/remote/factory-starters.remote.js';
	import {
		edit_factory_teams,
		remove_factory_member,
	} from '#lib/remote/factory-teams.remote.js';
	import {
		board_presets,
		factory_board,
		factory_plan,
	} from '#lib/factory/board/convert.js';
	import { team_fitting } from '#lib/factory/fit.js';
	import {
		as_member_tools,
		member_tools,
	} from '#lib/factory/team.js';
	import { get_history } from '#lib/remote/history.remote.js';
	import {
		starters_copy as copy,
		factory_detail_copy,
		product,
		team_board_copy,
		team_page_copy,
	} from '#lib/messaging.js';
	import {
		get_capabilities,
		get_run_models,
	} from '#lib/remote/runs.remote.js';
	import { get_change } from '#lib/remote/team-changes.remote.js';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { fromStore, toStore } from 'svelte/store';
	import { factory_activity } from '../activity.js';

	const factory_id = $derived(page.params.id ?? '');

	// One await for all, so none waits for another.
	const [
		factory,
		first_change,
		models,
		builtin,
		history,
		starters,
		capabilities,
	] = $derived(
		await Promise.all([
			get_factory(factory_id),
			get_change({ kind: 'factory', id: factory_id }),
			get_run_models(),
			get_builtin_room_settings(),
			get_history({ type: 'factory', id: factory_id }),
			get_factory_starters(),
			get_capabilities(),
		]),
	);

	const tools = $derived(member_tools(capabilities));

	// The change by asking is live; the stream closes when the page is left.
	const activity = $derived(fromStore(factory_activity(factory_id)));
	const change = $derived(activity.current.change ?? first_change);
	const fitting = $derived(team_fitting(change));

	// What an added lead and member start as: the default team's.
	const board_start = $derived.by(() => {
		const model = models[0]?.id ?? '';

		return board_presets(
			starters.find((each) => each.is_default),
			model,
			models.map((each) => each.id),
			tools,
		);
	});

	/** Reads the factory and its log again after it may have changed. */
	const refresh = () =>
		Promise.all([
			get_factory(factory_id).refresh(),
			get_history({ type: 'factory', id: factory_id }).refresh(),
		]);

	// A change applied, here or in another tab, changes the team.
	onMount(() => {
		let previous: string | undefined;

		return toStore(() => change.change?.status).subscribe(
			(status) => {
				if (previous !== undefined && status !== previous)
					void refresh();
				previous = status;
			},
		);
	});

	async function done(work: Promise<unknown>, message: string) {
		await work;
		toast.success(message);
		await refresh();
	}

	const source = $derived<FactorySource>({
		kind: 'factory',
		id: factory_id,
		name: factory.name,
		description: factory.description,
		board: factory_board(factory),
		change,
		room: factory,
		builtin,
		history,
		models,
		tools,
		prompt: factory.conversation_prompt?.trim()
			? factory.conversation_prompt
			: builtin.conversation_prompt,
		presets: board_start,
		editable: page.data.edit_permissions.agent && !fitting,
		deletable: page.data.delete_permissions.agent,
		starter: factory.starter,
		// A refusal from the board is a toast; the board shows it as it was.
		change_team: async (next, reason) => {
			const plan = factory_plan(next);

			try {
				await done(
					edit_factory_teams({
						factory_id,
						reason,
						teams: plan.teams,
						members: plan.members.map((member) =>
							member.agent_id === null
								? {
										...member,
										allowed_tools: as_member_tools(
											member.allowed_tools,
										),
									}
								: member,
						),
					}),
					team_board_copy.saved,
				);
			} catch (error) {
				toast.error(
					error instanceof Error ? error.message : String(error),
				);
			}
		},
		save_member: async (member, input) => {
			const { name, instructions, allowed_tools, ...rest } = input;

			const member_id = factory.members.find(
				(each) => each.agent_id === member.agent_id,
			)?.id;

			if (member_id)
				await done(
					update_factory_member({
						factory_id,
						member_id,
						agent: { name, instructions },
						allowed_tools: as_member_tools(allowed_tools),
						...rest,
					}),
					copy.member_saved(name),
				);
		},
		save_room: (settings) =>
			done(
				// The factory takes blank for its built-in prompt.
				set_factory_settings({
					factory_id,
					...settings,
					conversation_prompt: settings.conversation_prompt ?? '',
				}),
				copy.room_saved,
			),
		remove_member: async (member) => {
			const removed = await remove_factory_member({
				factory_id,
				agent_id: member.agent_id ?? '',
			});

			toast.success(
				team_page_copy.member_removed(removed.member_name),
			);
			await refresh();
		},
		remove: async () => {
			await delete_factory(factory_id);
		},
		rename: (input) =>
			done(
				rename_factory({ factory_id, ...input }),
				factory_detail_copy.renamed,
			),
		save_as: () => save_factory_as_starter(factory_id),
		preview: () => get_starter_copy_preview(factory_id),
		update: () => update_factory_starter(factory_id),
	});
</script>

<svelte:head>
	<title
		>{team_page_copy.factory_title} | {factory.name} | {product.name}</title
	>
</svelte:head>

<TeamPage {source} />
