<script lang="ts">
	import ConversationList from '#lib/components/factory/conversation-list.svelte';
	import ConversationPrompt from '#lib/components/factory/conversation-prompt.svelte';
	import EditMemberPanel from '#lib/components/factory/edit-member-panel.svelte';
	import StartConversation from '#lib/components/factory/start-conversation.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import {
		create_factory_thread,
		get_builtin_conversation_prompt,
		get_factory,
		get_factory_threads,
		send_factory_message,
		set_factory_conversation_prompt,
	} from '#lib/factories.remote.js';
	import {
		factories_copy,
		factory_detail_copy,
		product,
	} from '#lib/messaging.js';
	import { get_run_models } from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import UsersIcon from '@lucide/svelte/icons/users';
	import WrenchIcon from '@lucide/svelte/icons/wrench';

	const factory_id = $derived(page.params.id ?? '');

	const [factory, threads, models, builtin] = $derived(
		await Promise.all([
			get_factory(factory_id),
			get_factory_threads(factory_id),
			get_run_models(),
			get_builtin_conversation_prompt(),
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

<svelte:head>
	<title>{factory.name} | {product.name}</title>
</svelte:head>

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
							<span class="text-muted-foreground">
								{factory.members.length}
							</span>
						</Button>
					{/snippet}
				</Sheet.Trigger>
			{/snippet}
		</PageHeader>
		<Sheet.Content class="w-full gap-0 sm:max-w-lg">
			<Sheet.Header class="border-b pe-12">
				<Sheet.Title>{factories_copy.team}</Sheet.Title>
				<Sheet.Description>
					{factory_detail_copy.team_description}
				</Sheet.Description>
			</Sheet.Header>
			<div class="min-h-0 flex-1 overflow-y-auto px-4">
				<ul class="divide-y">
					{#each factory.members as member (member.id)}
						<li class="grid min-w-0 gap-2 py-4">
							<div class="flex items-center gap-2">
								<a
									class="min-w-0 truncate text-sm font-medium underline-offset-4 hover:underline"
									href={`/agents/${member.agent_id}`}
								>
									{member.name}
								</a>
								<Badge variant="secondary" class="shrink-0">
									{member.role === 'lead'
										? factories_copy.lead
										: factories_copy.member}
								</Badge>
								{#if page.data.edit_permissions.agent && editing_member !== member.id}
									<Button
										type="button"
										variant="ghost"
										size="sm"
										class="ms-auto shrink-0 text-muted-foreground"
										aria-label={`${factories_copy.edit_member}: ${member.name}`}
										onclick={() => (editing_member = member.id)}
									>
										<PencilIcon />
										{factories_copy.edit}
									</Button>
								{/if}
							</div>
							{#if editing_member === member.id}
								<EditMemberPanel
									{factory_id}
									{member}
									done={() => (editing_member = null)}
								/>
							{:else}
								<p
									class="line-clamp-4 text-sm wrap-break-word whitespace-pre-wrap text-muted-foreground"
								>
									{member.responsibilities}
								</p>
								<div class="flex flex-wrap gap-1.5">
									<Badge variant="outline" class="max-w-full">
										<span class="truncate">
											{models.find(
												(model) => model.id === member.model_id,
											)?.label ?? member.model_id}
										</span>
									</Badge>
									{#each member.allowed_tools as tool (tool)}
										<Badge variant="outline">
											<WrenchIcon />{tool}
										</Badge>
									{:else}
										<Badge
											variant="outline"
											class="text-muted-foreground"
										>
											{factories_copy.no_tools}
										</Badge>
									{/each}
								</div>
							{/if}
						</li>
					{/each}
				</ul>
				{#key `${factory_id}:${factory.conversation_prompt}`}
					<ConversationPrompt
						value={factory.conversation_prompt}
						{builtin}
						editable={page.data.edit_permissions.agent}
						save={(conversation_prompt) =>
							set_factory_conversation_prompt({
								factory_id,
								conversation_prompt,
							})}
					/>
				{/key}
			</div>
		</Sheet.Content>
	</Sheet.Root>

	{#if can_start && lead}
		{#key factory_id}
			<StartConversation
				members={factory.members.map((member) => ({
					id: member.agent_id,
					name: member.name,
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

	<ConversationList {factory_id} {threads} {can_start} />
</div>
