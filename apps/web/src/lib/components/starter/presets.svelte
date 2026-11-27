<!-- The two role presets, what a new lead or a new specialist starts as: two member cards, each edited in a sheet (with Reset to built-in and History), and a request box that changes them by asking, shown as a diff before anything is saved. -->
<script lang="ts">
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import {
		get_builtin_room_settings,
		get_factory_presets,
		reset_factory_preset,
		save_factory_preset,
	} from '#lib/factories.remote.js';
	import { starter_marks } from '#lib/factory/starter.js';
	import {
		as_member_tools,
		member_tools,
	} from '#lib/factory/team.js';
	import { live_events } from '#lib/live-events.js';
	import { teams_copy as copy } from '#lib/messaging.js';
	import {
		apply_preset_change,
		ask_preset_change,
		discard_preset_change,
		get_preset_change,
	} from '#lib/preset-changes.remote.js';
	import {
		get_capabilities,
		get_run_models,
	} from '#lib/runs.remote.js';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import type {
		FactoryPreset,
		StarterChangeState,
	} from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Sheet from '@werkerai/ui/sheet';
	import { toast } from 'svelte-sonner';
	import { fromStore } from 'svelte/store';
	import Ask from './ask.svelte';
	import MemberCard from './member-card.svelte';
	import MemberEditor from './member-editor.svelte';

	let { editable }: { editable: boolean } = $props();

	const [presets, models, capabilities, builtin, first_change] =
		$derived(
			await Promise.all([
				get_factory_presets(),
				get_run_models(),
				get_capabilities(),
				get_builtin_room_settings(),
				get_preset_change(),
			]),
		);

	const tools = $derived(member_tools(capabilities));

	/** A preset as a member, with its defaults resolved as a new factory does. */
	const resolved = (preset: FactoryPreset) => ({
		role: preset.role,
		name: preset.name,
		instructions: preset.instructions,
		responsibilities: preset.responsibilities,
		model_id:
			(
				models.find((model) => model.id === preset.model_id) ??
				models[0]
			)?.id ?? '',
		allowed_tools:
			preset.allowed_tools ?? (preset.role === 'member' ? tools : []),
	});

	const members = $derived(presets.map(resolved));
	const marks = $derived(starter_marks(members));

	const live = $derived(
		fromStore(
			live_events<{ change: StarterChangeState }>(
				'/factories/presets/activity',
				['change'],
			),
		),
	);

	const change = $derived(live.current.change ?? first_change);

	let editing = $state<FactoryPreset['role']>();

	const preset = $derived(
		presets.find((each) => each.role === editing),
	);

	async function attempt<T>(work: () => Promise<T>, message: string) {
		try {
			await work();
			toast.success(message);
			await Promise.all([
				get_factory_presets().refresh(),
				get_preset_change().refresh(),
			]);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		}
	}
</script>

<section
	class="grid gap-3 border-t pt-5"
	aria-label={copy.presets_title}
>
	<div class="grid gap-1">
		<h2 class="text-sm font-medium">{copy.presets_title}</h2>
		<p class="max-w-prose text-sm text-muted-foreground">
			{copy.presets_hint}
		</p>
	</div>
	<ul class="grid gap-2 sm:grid-cols-2">
		{#each presets as item, index (item.role)}
			<li class="min-w-0">
				<MemberCard
					member={members[index]!}
					mark={marks[index]}
					{models}
					badge={item.customised ? copy.edited : copy.builtin}
				>
					{#snippet actions()}
						{#if editable}
							<Button
								type="button"
								variant="ghost"
								size="sm"
								class="text-muted-foreground"
								onclick={() => (editing = item.role)}
							>
								<PencilIcon />{copy.edit}
							</Button>
						{/if}
						<HistorySheet
							type="factory_preset"
							id={item.role}
							can_restore={editable}
						/>
					{/snippet}
				</MemberCard>
			</li>
		{/each}
	</ul>
	<Ask
		current={change}
		{members}
		{marks}
		{editable}
		words={{
			ask: copy.preset_ask,
			ask_label: copy.preset_ask_label,
			ask_placeholder: copy.preset_ask_placeholder,
			stale: copy.preset_stale,
			no_changes: copy.preset_no_changes,
			failed_hint: copy.preset_failed_hint,
			read_only: copy.preset_read_only,
		}}
		ask={async (request) => {
			await ask_preset_change({ request });
		}}
		apply={(change_id) =>
			attempt(
				() => apply_preset_change(change_id),
				copy.preset_applied,
			)}
		discard={(change_id) =>
			attempt(() => discard_preset_change(change_id), copy.discarded)}
	/>
</section>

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
			<Sheet.Title>
				{editing === 'lead' ? copy.lead : copy.member}
			</Sheet.Title>
			<Sheet.Description>{copy.presets_hint}</Sheet.Description>
		</Sheet.Header>
		<div class="min-h-0 flex-1 overflow-y-auto p-4">
			{#if preset}
				{@const role = preset.role}
				{#key `${role}:${preset.customised}`}
					<MemberEditor
						member={resolved(preset)}
						{models}
						{tools}
						prompt={builtin.conversation_prompt}
						save={async (input) => {
							await save_factory_preset({
								role,
								...input,
								allowed_tools: as_member_tools(input.allowed_tools),
							});
							toast.success(copy.preset_saved);
							editing = undefined;
						}}
						cancel={() => (editing = undefined)}
					>
						{#snippet footer()}
							{#if preset.customised}
								<Button
									type="button"
									variant="ghost"
									size="sm"
									class="text-muted-foreground"
									onclick={() =>
										attempt(async () => {
											await reset_factory_preset(role);
											editing = undefined;
										}, copy.preset_reset)}
								>
									{copy.reset}
								</Button>
							{/if}
						{/snippet}
					</MemberEditor>
				{/key}
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>
