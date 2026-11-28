<!-- A saved team's page (a starter): the shared team page, read and saved through the starter remotes. -->
<script lang="ts">
	import type { StarterSource } from '#lib/components/team-page/source.js';
	import TeamPage from '#lib/components/team-page/team-page.svelte';
	import {
		get_builtin_room_settings,
		get_factory_presets,
	} from '#lib/factories.remote.js';
	import {
		delete_factory_starter,
		edit_starter_member,
		edit_starter_settings,
		edit_starter_team,
		get_starter_overview,
		rename_factory_starter,
		update_factory_starter,
	} from '#lib/factory-starters.remote.js';
	import {
		preset_fields,
		starter_board,
		starter_plan,
	} from '#lib/factory/board/convert.js';
	import { member_tools } from '#lib/factory/team.js';
	import { get_history } from '#lib/history.remote.js';
	import { live_events } from '#lib/live-events.js';
	import {
		starters_copy as copy,
		factory_starters_copy,
		product,
		team_page_copy,
	} from '#lib/messaging.js';
	import {
		get_capabilities,
		get_run_models,
	} from '#lib/runs.remote.js';
	import { get_change } from '#lib/team-changes.remote.js';
	import { page } from '$app/state';
	import type { StarterChangeState } from '@werkerai/domain';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { fromStore, toStore } from 'svelte/store';

	const starter_id = $derived(page.params.id ?? '');

	const history_of = $derived({
		type: 'factory_starter' as const,
		id: starter_id,
	});

	// One await for all, so none waits for another.
	const [
		starter,
		first_change,
		models,
		builtin,
		history,
		presets,
		capabilities,
	] = $derived(
		await Promise.all([
			get_starter_overview(starter_id),
			get_change({ kind: 'starter', id: starter_id }),
			get_run_models(),
			get_builtin_room_settings(),
			get_history(history_of),
			get_factory_presets(),
			get_capabilities(),
		]),
	);

	const tools = $derived(member_tools(capabilities));

	// What an added lead and member start as: the role presets, resolved.
	const board_presets = $derived.by(() => {
		const model =
			starter.members.find((each) => each.role === 'member')
				?.model_id ??
			models[0]?.id ??
			'';

		const preset_of = (role: 'lead' | 'member') =>
			preset_fields(
				presets.find((each) => each.role === role),
				role,
				model,
				tools,
			);

		return { lead: preset_of('lead'), member: preset_of('member') };
	});

	const editable = $derived(page.data.edit_permissions.agent);

	// The change by asking is live; the stream closes when the page is left.
	const live = $derived(
		fromStore(
			live_events<{ change: StarterChangeState }>(
				`/factories/teams/${encodeURIComponent(starter_id)}/activity`,
				['change'],
			),
		),
	);

	const change = $derived(live.current.change ?? first_change);

	/** Reads the starter and its log again after it may have changed. */
	const refresh = () =>
		Promise.all([
			get_starter_overview(starter_id).refresh(),
			get_history(history_of).refresh(),
		]);

	// A change applied or discarded, here or in another tab, changes
	// what the starter is and whether a proposal is stale.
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

	/** A change from a menu, where a refusal is shown as a toast. */
	async function attempt<T>(work: () => Promise<T>, message: string) {
		try {
			await done(work(), message);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		}
	}

	const source = $derived<StarterSource>({
		kind: 'starter',
		id: starter_id,
		name: starter.name,
		description: starter.description,
		board: starter_board(starter.teams, starter.members),
		change,
		room: starter,
		builtin,
		history,
		models,
		tools,
		prompt:
			starter.conversation_prompt ?? builtin.conversation_prompt,
		presets: board_presets,
		editable,
		deletable: editable,
		outcomes: starter.outcomes,
		drift: starter.drift,
		change_team: (next, reason) =>
			attempt(
				() =>
					edit_starter_team({
						starter_id,
						updated_at: starter.updated_at,
						reason,
						...starter_plan(next),
					}),
				reason,
			),
		save_member: (member, input) =>
			done(
				edit_starter_member({
					starter_id,
					index: starter.members.findIndex(
						(each) => each.name === member.name,
					),
					...input,
				}),
				copy.member_saved(input.name),
			),
		save_room: (settings) =>
			done(
				edit_starter_settings({ starter_id, ...settings }),
				copy.room_saved,
			),
		rename: (input) =>
			done(
				rename_factory_starter({ starter_id, ...input }),
				factory_starters_copy.renamed,
			),
		remove: async () => {
			await delete_factory_starter(starter_id);
		},
		copy_in: (factory) =>
			done(
				update_factory_starter(factory.factory_id),
				copy.copied(factory.factory_name),
			),
	});
</script>

<svelte:head>
	<title>
		{starter.name} | {team_page_copy.saved_team} | {product.name}
	</title>
</svelte:head>

<TeamPage {source} />
