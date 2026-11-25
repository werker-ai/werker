<script lang="ts">
	import ConversationList from '#lib/components/factory/conversation-list.svelte';
	import StartConversation from '#lib/components/factory/start-conversation.svelte';
	import TeamSettings from '#lib/components/factory/team-settings.svelte';
	import TeamSetupLive from '#lib/components/factory/team-setup-live.svelte';
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import {
		create_factory_thread,
		get_factory,
		send_factory_message,
		watch_factory_threads,
	} from '#lib/factories.remote.js';
	import { get_team_setup } from '#lib/factory-team.remote.js';
	import {
		factories_copy,
		factory_detail_copy,
		factory_team_copy,
		product,
	} from '#lib/messaging.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import UsersIcon from '@lucide/svelte/icons/users';

	const factory_id = $derived(page.params.id ?? '');

	const threads = $derived(watch_factory_threads(factory_id));
	const team_setup = $derived(get_team_setup(factory_id));
	const factory = $derived(await get_factory(factory_id));

	// The setup's status as last seen live, for the factory it was seen
	// in; until then, as the page was loaded with.
	let seen = $state<{ factory_id: string; status: string | null }>();

	// While the team is being written a message cannot be sent, and the
	// team cannot be set up again.
	const setting_up = $derived(
		(seen?.factory_id === factory_id
			? seen.status
			: (team_setup.current?.setup?.status ?? null)) === 'working',
	);

	const lead = $derived(
		factory.members.find((member) => member.role === 'lead'),
	);

	const can_start = $derived(
		page.data.run_permissions.run_agent && !!lead,
	);
</script>

<svelte:head>
	<title>{factory.name} | {product.name}</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	{#key factory_id}
		<Sheet.Root>
			<PageHeader
				title={factory.name}
				description={factory.description}
			>
				{#snippet actions()}
					<div class="flex flex-wrap items-center gap-2">
						<HistorySheet
							type="factory"
							id={factory_id}
							can_restore={page.data.edit_permissions.agent}
						/>
						<Sheet.Trigger>
							{#snippet child({ props })}
								<Button {...props} variant="outline" size="sm">
									<UsersIcon />{factories_copy.team}
									<span class="text-muted-foreground">
										{factory.members.length}
									</span>
								</Button>
							{/snippet}
						</Sheet.Trigger>
					</div>
				{/snippet}
			</PageHeader>
			<Sheet.Content class="w-full gap-0 sm:max-w-lg">
				<Sheet.Header class="border-b pe-12">
					<Sheet.Title>{factories_copy.team}</Sheet.Title>
					<Sheet.Description>
						{factory_detail_copy.team_description}
					</Sheet.Description>
				</Sheet.Header>
				<svelte:boundary>
					<TeamSettings
						{factory}
						setting_up={!team_setup.current || setting_up}
					/>
					{#snippet pending()}
						<p role="status" class="px-4 text-muted-foreground">
							{factory_detail_copy.loading_team}
						</p>
					{/snippet}
				</svelte:boundary>
			</Sheet.Content>
		</Sheet.Root>
	{/key}

	{#key factory_id}
		<svelte:boundary>
			<TeamSetupLive
				{factory_id}
				initial={await team_setup}
				members={factory.members}
				show_team={threads.current?.length === 0}
				can_retry={page.data.edit_permissions.agent}
				onstatus={(status) => (seen = { factory_id, status })}
			/>
			{#snippet pending()}<p
					role="status"
					class="text-muted-foreground"
				>
					{factory_detail_copy.loading_team}
				</p>{/snippet}
		</svelte:boundary>
	{/key}

	{#if can_start && lead && team_setup.current}
		{#key factory_id}
			<StartConversation
				hold={setting_up ? factory_team_copy.hold : ''}
				members={factory.members.map((member) => ({
					id: member.agent_id,
					name: member.name,
					role: member.role,
				}))}
				default_recipients={[lead.agent_id]}
				create={(subject) =>
					create_factory_thread({ factory_id, subject })}
				send={(input) =>
					send_factory_message({ factory_id, ...input })}
				open={(thread_id) =>
					goto(`/factories/${factory_id}/threads/${thread_id}`)}
			/>
		{/key}
	{/if}

	{#key factory_id}
		<svelte:boundary>
			<ConversationList
				{factory_id}
				threads={await threads}
				{can_start}
			/>
			{#snippet pending()}<p
					role="status"
					class="text-muted-foreground"
				>
					{factory_detail_copy.loading_conversations}
				</p>{/snippet}
		</svelte:boundary>
	{/key}
</div>
