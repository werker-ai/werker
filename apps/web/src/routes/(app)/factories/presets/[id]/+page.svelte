<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import Actions from '#lib/components/starter/actions.svelte';
	import Ask from '#lib/components/starter/ask.svelte';
	import Drift from '#lib/components/starter/drift.svelte';
	import Log from '#lib/components/starter/log.svelte';
	import Members from '#lib/components/starter/members.svelte';
	import Outcomes from '#lib/components/starter/outcomes.svelte';
	import Room from '#lib/components/starter/room.svelte';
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
	import { preset_fields } from '#lib/factory/board/convert.js';
	import { purpose } from '#lib/factory/purpose.js';
	import { starter_marks } from '#lib/factory/starter.js';
	import { member_tools } from '#lib/factory/team.js';
	import { get_history } from '#lib/history.remote.js';
	import { live_events } from '#lib/live-events.js';
	import {
		starters_copy as copy,
		factory_starters_copy,
		product,
	} from '#lib/messaging.js';
	import {
		get_capabilities,
		get_run_models,
	} from '#lib/runs.remote.js';
	import {
		apply_starter_change,
		ask_starter_change,
		discard_starter_change,
		get_starter_change,
	} from '#lib/starter-changes.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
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
			get_starter_change(starter_id),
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

	const prompt = $derived(
		starter.conversation_prompt ?? builtin.conversation_prompt,
	);

	const editable = $derived(page.data.edit_permissions.agent);

	const marks = $derived(
		starter_marks(starter.members, starter.teams),
	);

	let history_open = $state(false);

	// The change by asking is live; the stream closes when the page is left.
	const live = $derived(
		fromStore(
			live_events<{ change: StarterChangeState }>(
				`/factories/presets/${encodeURIComponent(starter_id)}/activity`,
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
</script>

<svelte:head>
	<title>{starter.name} | {copy.title} | {product.name}</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	<a
		href="/factories/presets"
		class="inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"
	>
		<ChevronLeftIcon class="size-4" />{copy.back}
	</a>
	<PageHeader
		title={starter.name}
		description={purpose(starter.description).line}
		one_line
	>
		{#snippet actions()}
			<Actions
				{starter}
				{editable}
				bind:history_open
				rename={(input) =>
					done(
						rename_factory_starter({ starter_id, ...input }),
						factory_starters_copy.renamed,
					)}
				remove={async () => {
					try {
						await delete_factory_starter(starter_id);
						toast.success(copy.deleted(starter.name));
						await goto('/factories/presets');
					} catch (error) {
						toast.error(
							error instanceof Error ? error.message : String(error),
						);
					}
				}}
			/>
		{/snippet}
	</PageHeader>

	<div
		class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
	>
		<div class="grid min-w-0 gap-6">
			<Ask
				current={change}
				members={starter.members}
				{marks}
				teams={starter.teams}
				{editable}
				ask={async (request) => {
					await ask_starter_change({ starter_id, request });
					await get_starter_change(starter_id).refresh();
				}}
				apply={(change_id) =>
					done(apply_starter_change(change_id), copy.applied)}
				discard={(change_id) =>
					done(discard_starter_change(change_id), copy.discarded)}
			/>
			<Members
				teams={starter.teams}
				members={starter.members}
				{models}
				{tools}
				{prompt}
				presets={board_presets}
				{editable}
				change_team={(content, reason) =>
					attempt(
						() =>
							edit_starter_team({
								starter_id,
								updated_at: starter.updated_at,
								reason,
								...content,
							}),
						reason,
					)}
				save={(index, input) =>
					done(
						edit_starter_member({ starter_id, index, ...input }),
						copy.member_saved(input.name),
					)}
			/>
			<Room
				value={starter}
				{builtin}
				{editable}
				save={(settings) =>
					done(
						edit_starter_settings({ starter_id, ...settings }),
						copy.room_saved,
					)}
			/>
		</div>
		<aside class="grid min-w-0 gap-6">
			<section class="grid gap-2" aria-label={copy.outcomes}>
				<h2 class="text-sm font-medium">{copy.outcomes}</h2>
				<div class="rounded-xl border bg-card p-4">
					<Outcomes outcomes={starter.outcomes} />
				</div>
			</section>
			<Drift
				drift={starter.drift}
				{marks}
				teams={starter.teams}
				{editable}
				copy_in={(factory) =>
					done(
						update_factory_starter(factory.factory_id),
						copy.copied(factory.factory_name),
					)}
			/>
			<Log
				entries={history}
				open_history={() => (history_open = true)}
			/>
		</aside>
	</div>
</div>
