<script lang="ts">
	import ConversationList from '#lib/components/factory/conversation_list.svelte';
	import EditMemberPanel from '#lib/components/factory/edit_member_panel.svelte';
	import StartConversation from '#lib/components/factory/start_conversation.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import {
		create_factory_thread,
		get_factory,
		get_factory_threads,
		send_factory_message,
	} from '#lib/factories.remote.js';
	import {
		factories_copy,
		factory_detail_copy,
		product,
	} from '#lib/messaging.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import UsersIcon from '@lucide/svelte/icons/users';

	const factory_id = $derived(page.params.id ?? '');

	const [factory, threads] = $derived(
		await Promise.all([
			get_factory(factory_id),
			get_factory_threads(factory_id),
		]),
	);

	const lead = $derived(
		factory.members.find((member) => member.role === 'lead'),
	);

	const can_start = $derived(
		page.data.run_permissions.run_agent && !!lead,
	);

	let editing_member = $state<string | null>(null);
</script>

<svelte:head
	><title>{factory.name} | {product.name}</title></svelte:head
>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 md:p-6">
	<Sheet.Root
		onOpenChange={(open) => {
			if (!open) editing_member = null;
		}}
	>
		<PageHeader
			title={factory.name}
			description={factory.description}
		>
			{#snippet actions()}
				<Sheet.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="outline" size="sm">
							<UsersIcon />{factories_copy.team}
							<span class="text-muted-foreground"
								>{factory.members.length}</span
							>
						</Button>
					{/snippet}
				</Sheet.Trigger>
			{/snippet}
		</PageHeader>
		<Sheet.Content class="w-full gap-0 sm:max-w-lg">
			<Sheet.Header class="border-b pe-12">
				<Sheet.Title>{factories_copy.team}</Sheet.Title>
				<Sheet.Description
					>{factory_detail_copy.team_description}</Sheet.Description
				>
			</Sheet.Header>
			<div class="min-h-0 flex-1 overflow-y-auto px-4">
				<ul class="divide-y">
					{#each factory.members as member (member.id)}
						<li class="grid min-w-0 gap-3 py-5">
							<div class="flex flex-wrap items-center gap-2">
								<a
									class="min-w-0 text-sm font-medium wrap-break-word underline-offset-4 hover:underline"
									href={`/agents/${member.agent_id}`}
									>{member.name}
								</a>
								<Badge variant="secondary">
									{member.role === 'lead'
										? factories_copy.lead
										: factories_copy.member}
								</Badge>
							</div>
							<p
								class="text-sm wrap-break-word whitespace-pre-wrap text-muted-foreground"
							>
								{member.responsibilities}
							</p>
							<p class="text-xs break-all text-muted-foreground">
								{factories_copy.model}: {member.model_id}
							</p>
							{#if page.data.edit_permissions.agent}
								{#if editing_member === member.id}
									<EditMemberPanel
										{factory_id}
										{member}
										done={() => (editing_member = null)}
									/>
								{:else}
									<Button
										type="button"
										variant="outline"
										size="sm"
										class="justify-self-start"
										onclick={() => (editing_member = member.id)}
									>
										{factories_copy.edit_member}
									</Button>
								{/if}
							{/if}
						</li>
					{/each}
				</ul>
			</div>
		</Sheet.Content>
	</Sheet.Root>

	{#if can_start && lead}
		{#key factory_id}
			<StartConversation
				lead_name={lead.name}
				create={(subject) =>
					create_factory_thread({ factory_id, subject })}
				send={(input) =>
					send_factory_message({
						factory_id,
						recipient_agent_id: lead.agent_id,
						...input,
					})}
				open={(thread_id) =>
					goto(`/factories/${factory_id}/threads/${thread_id}`)}
			/>
		{/key}
	{/if}

	<ConversationList {factory_id} {threads} {can_start} />
</div>
