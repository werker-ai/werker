<script lang="ts">
	import EditMemberPanel from '#lib/components/factory/edit-member-panel.svelte';
	import RoomSettings from '#lib/components/factory/room-settings.svelte';
	import StarterActions from '#lib/components/factory/starter-actions.svelte';
	import TeamSetupAgain from '#lib/components/factory/team-setup-again.svelte';
	import {
		type get_factory,
		get_builtin_room_settings,
		set_factory_settings,
	} from '#lib/factories.remote.js';
	import {
		get_starter_copy_preview,
		save_factory_as_starter,
		update_factory_starter,
	} from '#lib/factory-starters.remote.js';
	import { set_up_team } from '#lib/factory-team.remote.js';
	import {
		factories_copy,
		factory_detail_copy,
	} from '#lib/messaging.js';
	import { get_run_models } from '#lib/runs.remote.js';
	import { page } from '$app/state';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import WrenchIcon from '@lucide/svelte/icons/wrench';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';

	let {
		factory,
		setting_up,
	}: {
		factory: Awaited<ReturnType<typeof get_factory>>;
		setting_up: boolean;
	} = $props();

	const factory_id = $derived(factory.id);

	const models = $derived(get_run_models().current);

	let editing_member = $state<string | null>(null);
</script>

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
						prompt={factory.conversation_prompt}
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
								{models?.find((model) => model.id === member.model_id)
									?.label ?? member.model_id}
							</span>
						</Badge>
						{#each member.allowed_tools as tool (tool)}
							<Badge variant="outline">
								<WrenchIcon />{tool}
							</Badge>
						{:else}
							<Badge variant="outline" class="text-muted-foreground">
								{factories_copy.no_tools}
							</Badge>
						{/each}
						{#if member.sandbox_image && member.allowed_tools.includes('shell')}
							<Badge
								variant="outline"
								class="max-w-full"
								title={factories_copy.sandbox_image_hint}
							>
								<span class="truncate font-mono">
									{member.sandbox_image}
								</span>
							</Badge>
						{/if}
					</div>
				{/if}
			</li>
		{/each}
	</ul>
	{#key `${factory_id}:${factory.conversation_prompt}:${factory.turn_limit}:${factory.listen}`}
		<svelte:boundary>
			<RoomSettings
				value={factory}
				builtin={await get_builtin_room_settings()}
				editable={page.data.edit_permissions.agent}
				save={(settings) =>
					set_factory_settings({ factory_id, ...settings })}
			/>
			{#snippet pending()}
				<p role="status" class="text-muted-foreground">
					{factory_detail_copy.loading_room}
				</p>
			{/snippet}
		</svelte:boundary>
	{/key}
	{#if page.data.edit_permissions.agent}
		{#key `${factory_id}:${factory.description}`}
			<TeamSetupAgain
				brief={factory.description}
				working={setting_up}
				run={(brief) => set_up_team({ factory_id, brief })}
			/>
		{/key}
		<StarterActions
			starter={factory.starter}
			save_as={() => save_factory_as_starter(factory_id)}
			preview={() => get_starter_copy_preview(factory_id)}
			update={() => update_factory_starter(factory_id)}
		/>
	{/if}
</div>
