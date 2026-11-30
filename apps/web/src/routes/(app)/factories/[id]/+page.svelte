<script lang="ts">
	import EditableTitle from '#lib/components/editable-title.svelte';
	import ConversationCounts from '#lib/components/factory/conversation-counts.svelte';
	import ConversationList from '#lib/components/factory/conversation-list.svelte';
	import FactoryRail from '#lib/components/factory/factory-rail.svelte';
	import FactorySetup from '#lib/components/factory/setup.svelte';
	import StartConversation from '#lib/components/factory/start-conversation.svelte';
	import StatusStrip from '#lib/components/factory/status-strip.svelte';
	import TeamFit from '#lib/components/factory/team-fit.svelte';
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import ItemFiles from '#lib/components/item/files.svelte';
	import ItemTabs from '#lib/components/item/tabs.svelte';
	import FactoryWork from '#lib/components/metrics/factory-work.svelte';
	import PageColumns from '#lib/components/page-columns.svelte';
	import PageFrame from '#lib/components/page-frame.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import {
		create_factory_thread,
		get_factory,
		rename_factory,
		send_factory_message,
	} from '#lib/factories.remote.js';
	import { team_fitting } from '#lib/factory/fit.js';
	import { member_marks } from '#lib/factory/marks.js';
	import { purpose, with_line } from '#lib/factory/purpose.js';
	import {
		factories_copy,
		factory_detail_copy,
		factory_team_copy,
		item_copy,
		product,
		team_rooms_copy,
	} from '#lib/messaging.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import UsersIcon from '@lucide/svelte/icons/users';
	import { has_teams } from '@werkerai/rules';
	import { Button } from '@werkerai/ui/button';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { fromStore, toStore } from 'svelte/store';
	import { factory_activity } from './activity.js';

	const factory_id = $derived(page.params.id ?? '');

	const stream = $derived(fromStore(factory_activity(factory_id)));
	const activity = $derived(stream.current);
	const factory = $derived(await get_factory(factory_id));

	// The fit, or a change applied elsewhere, changes the team: read
	// the factory again once the change's status moves on.
	onMount(() => {
		let previous: string | undefined;

		return toStore(() => activity.change?.change?.status).subscribe(
			(status) => {
				if (previous !== undefined && status !== previous)
					void get_factory(factory_id).refresh();
				previous = status;
			},
		);
	});

	const hold = $derived.by(() => {
		if (activity.disconnected)
			return factory_detail_copy.team_unavailable;

		if (!activity.change) return factory_detail_copy.loading_team;

		return team_fitting(activity.change)
			? factory_team_copy.hold
			: '';
	});

	const lead = $derived(
		factory.members.find((member) => member.role === 'lead'),
	);

	const can_start = $derived(
		page.data.run_permissions.run_agent && !!lead,
	);

	// The lead first, then the specialists as the factory lists them
	// (with teams: by team, each team's lead first).
	const marks = $derived(
		member_marks(
			[...factory.members].sort(
				(a, b) =>
					Number(b.role === 'lead') - Number(a.role === 'lead'),
			),
			factory.teams,
		),
	);

	const teamed = $derived(has_teams(factory));

	const told = $derived(purpose(factory.description));

	// Under Brief: the whole description when one line cannot hold it.
	const more = $derived(
		told.rest || told.line.length > 120 ? factory.description : '',
	);

	const tabs = [
		{ value: 'conversations', label: item_copy.tab.conversations },
		{ value: 'setup', label: item_copy.tab.setup },
		{ value: 'files', label: item_copy.tab.files },
		{ value: 'performance', label: item_copy.tab.performance },
	];

	async function rename(input: {
		name: string;
		description: string;
	}) {
		try {
			await rename_factory({ factory_id, ...input });
			toast.success(factory_detail_copy.renamed);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		}
	}
</script>

<svelte:head>
	<title>{factory.name} | {product.name}</title>
</svelte:head>

<PageFrame>
	<PageHeader title={factory.name} description={told.line} one_line>
		{#snippet edit_title()}
			<EditableTitle
				value={factory.name}
				label={factory_detail_copy.edit_name}
				editable={page.data.edit_permissions.agent}
				required
				save={(name) =>
					rename({ name, description: factory.description })}
			/>
		{/snippet}
		{#snippet edit_description()}
			<EditableTitle
				value={told.line}
				label={factory_detail_copy.edit_description}
				editable={page.data.edit_permissions.agent}
				placeholder={page.data.edit_permissions.agent
					? factory_detail_copy.no_description
					: ''}
				save={(line) =>
					rename({
						name: factory.name,
						description: with_line(factory.description, line),
					})}
			/>
		{/snippet}
		{#snippet facts()}
			<span>{item_copy.by_message}</span>
			<ConversationCounts rooms={activity.status?.rooms ?? []} />
		{/snippet}
		{#snippet actions()}
			<div class="flex flex-wrap items-center gap-2">
				<HistorySheet
					type="factory"
					id={factory_id}
					can_restore={page.data.edit_permissions.agent}
				/>
				<Button
					variant="outline"
					size="sm"
					href={`/factories/${factory_id}/team`}
					aria-label={teamed
						? team_rooms_copy.teams_label(
								factory.teams.length,
								factory.members.length,
							)
						: undefined}
				>
					<UsersIcon />{factories_copy.team}
					<span class="text-muted-foreground">
						{teamed
							? team_rooms_copy.teams_count(
									factory.teams.length,
									factory.members.length,
								)
							: factory.members.length}
					</span>
				</Button>
			</div>
		{/snippet}
	</PageHeader>

	<StatusStrip {marks} status={activity.status} shape={factory} />

	{#if !activity.change}
		<p role="status" class="text-muted-foreground">
			{activity.disconnected
				? factory_detail_copy.team_unavailable
				: factory_detail_copy.loading_team}
		</p>
	{:else}
		<TeamFit {factory_id} state={activity.change} />
	{/if}

	<ItemTabs {tabs}>
		{#snippet children(tab)}
			{#if tab === 'conversations'}
				<PageColumns>
					{#if can_start && lead}
						{#key factory_id}
							<StartConversation
								{hold}
								members={factory.members.map((member) => ({
									id: member.agent_id,
									name: member.name,
									role: member.role,
									team_id: member.team_id,
								}))}
								teams={factory.teams}
								default_recipients={[lead.agent_id]}
								create={(subject, team_id) =>
									create_factory_thread(
										team_id === undefined
											? { factory_id, subject }
											: { factory_id, subject, team_id },
									)}
								send={(input) =>
									send_factory_message({ factory_id, ...input })}
								open={(thread_id) =>
									goto(
										`/factories/${factory_id}/threads/${thread_id}`,
									)}
							/>
						{/key}
					{/if}

					{#if activity.threads}
						<ConversationList
							{factory_id}
							threads={activity.threads}
							{can_start}
							rooms={activity.status?.rooms}
							{marks}
							teams={factory.teams}
						/>
					{:else}
						<p role="status" class="text-muted-foreground">
							{factory_detail_copy.loading_conversations}
						</p>
					{/if}
					{#snippet side()}
						<FactoryRail
							{factory_id}
							{marks}
							status={activity.status}
						/>
					{/snippet}
				</PageColumns>
			{:else if tab === 'setup'}
				<FactorySetup {factory} {more} />
			{:else if tab === 'files'}
				<ItemFiles owner={{ kind: 'factory', id: factory_id }} />
			{:else}
				<div class="grid gap-6">
					{#key factory_id}
						<FactoryWork {factory_id} />
					{/key}
				</div>
			{/if}
		{/snippet}
	</ItemTabs>
</PageFrame>
