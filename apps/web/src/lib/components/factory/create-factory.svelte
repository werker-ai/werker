<script lang="ts">
	import ModelPicker from '#lib/components/model-picker.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import {
		factories_copy,
		factory_starters_copy,
	} from '#lib/messaging.js';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import UsersIcon from '@lucide/svelte/icons/users';
	import XIcon from '@lucide/svelte/icons/x';
	import type { FactoryPreset, RunModel } from '@werkerai/domain';

	const tool_names = ['shell', 'classify'] as const;

	type Tool = (typeof tool_names)[number];

	type FactoryDraft = {
		name: string;
		description: string;
		members: {
			agent_id: string;
			model_id: string;
			responsibilities: string;
			role: 'lead' | 'member';
			allowed_tools: Tool[];
		}[];
		/** Start from this saved team; `members` is then empty. */
		starter_id?: string;
		/** With a starter: one model for the whole team, when picked. */
		model_id?: string;
	};

	let {
		agents,
		models,
		tools = [],
		presets,
		starters = [],
		create,
	}: {
		/** Saved agents a member can be copied from instead of a preset. */
		agents: readonly { id: string; name: string }[];
		models: readonly RunModel[];
		/** Tools this tenant can actually use, for a preset without its own. */
		tools?: readonly Tool[];
		/** The lead and specialist presets new members start from. */
		presets: readonly FactoryPreset[];
		/** Saved teams to start from instead of the presets. */
		starters?: readonly {
			id: string;
			name: string;
			members: readonly unknown[];
		}[];
		create: (input: FactoryDraft) => Promise<void>;
	} = $props();

	const id = $props.id();
	let name = $state('');
	let description = $state('');

	// A model picked here overrides the presets' models for the whole team.
	let model_override = $state('');

	// 'presets' is the default team: the lead and specialist presets.
	let start_from = $state('presets');
	let lead = $state('preset:lead');
	let next_key = 1;
	let specialists = $state([{ key: 0, agent_id: 'preset:member' }]);
	let pending = $state(false);
	let failure = $state('');
	let name_input = $state<HTMLInputElement | null>(null);

	/** What a new member of this role starts with, defaults resolved. */
	function starting(role: 'lead' | 'member') {
		const preset = presets.find((item) => item.role === role);

		const preset_model = models.find(
			(model) => model.id === preset?.model_id,
		);

		return {
			role,
			responsibilities: preset?.responsibilities ?? '',
			// A preset's model the tenant no longer offers falls back too.
			model_id:
				model_override || (preset_model ?? models[0])?.id || '',
			allowed_tools: tool_names.filter((tool) =>
				(
					preset?.allowed_tools ?? (role === 'member' ? tools : [])
				).includes(tool),
			),
		};
	}

	const starter = $derived(
		starters.find((item) => item.id === start_from),
	);

	// A starter's members keep their own models unless one is picked.
	const model_id = $derived(
		starter ? model_override : starting('lead').model_id,
	);

	const has_model = $derived(
		starter ? models.length > 0 : !!model_id,
	);

	const can_submit = $derived(
		name.trim().length > 0 && has_model && !pending,
	);

	/** The team as it is sent: a starter to resolve, or each member. */
	function team(): Pick<
		FactoryDraft,
		'members' | 'starter_id' | 'model_id'
	> {
		if (starter && model_override)
			return {
				members: [],
				starter_id: starter.id,
				model_id: model_override,
			};

		if (starter) return { members: [], starter_id: starter.id };

		return {
			members: [
				{ agent_id: lead, ...starting('lead') },
				...specialists.map(({ agent_id }) => ({
					agent_id,
					...starting('member'),
				})),
			],
		};
	}

	const template_name = (agent_id: string, preset: string) =>
		agents.find((agent) => agent.id === agent_id)?.name ?? preset;

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		failure = '';

		if (!name.trim() || !has_model) {
			failure = name.trim()
				? factories_copy.model_required
				: factories_copy.name_required;
			name_input?.focus();

			return;
		}

		pending = true;

		try {
			await create({
				name: name.trim(),
				description: description.trim(),
				...team(),
			});
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}

	// Enter submits; Shift+Enter adds a new line.
	function on_keydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing)
			return;
		event.preventDefault();

		if (
			can_submit &&
			event.currentTarget instanceof HTMLTextAreaElement
		)
			event.currentTarget.form?.requestSubmit();
	}
</script>

{#snippet team_picker()}
	<Popover.Root>
		<Popover.Trigger>
			{#snippet child({ props })}
				<Button
					variant="ghost"
					size="sm"
					class="text-muted-foreground"
					{...props}
				>
					<UsersIcon />
					{factories_copy.team_summary(specialists.length)}
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content align="start" class="grid w-80 gap-3 text-sm">
			<p class="text-muted-foreground">
				{factories_copy.presets_hint}
				<a
					href="/factories/presets"
					class="text-foreground underline underline-offset-4"
					>{factories_copy.edit_presets}
				</a>
			</p>
			<div class="grid gap-2">
				<div class="flex items-center gap-2">
					<span class="w-20 shrink-0 text-muted-foreground">
						{factories_copy.lead}
					</span>
					<Select.Root type="single" bind:value={lead}>
						<Select.Trigger
							size="sm"
							class="min-w-0 flex-1"
							aria-label={`${factories_copy.lead}: ${factories_copy.template}`}
						>
							<span class="truncate">
								{template_name(lead, factories_copy.lead_preset)}
							</span>
						</Select.Trigger>
						<Select.Content>
							<Select.Item
								value="preset:lead"
								label={factories_copy.lead_preset}
							/>
							{#each agents as agent (agent.id)}
								<Select.Item value={agent.id} label={agent.name} />
							{/each}
						</Select.Content>
					</Select.Root>
				</div>
				{#each specialists as specialist, index (specialist.key)}
					{@const label = factories_copy.member_number(index + 1)}
					<div class="flex items-center gap-2">
						<span class="w-20 shrink-0 text-muted-foreground">
							{label}
						</span>
						<Select.Root
							type="single"
							bind:value={specialist.agent_id}
						>
							<Select.Trigger
								size="sm"
								class="min-w-0 flex-1"
								aria-label={`${label}: ${factories_copy.template}`}
							>
								<span class="truncate">
									{template_name(
										specialist.agent_id,
										factories_copy.member_preset,
									)}
								</span>
							</Select.Trigger>
							<Select.Content>
								<Select.Item
									value="preset:member"
									label={factories_copy.member_preset}
								/>
								{#each agents as agent (agent.id)}
									<Select.Item value={agent.id} label={agent.name} />
								{/each}
							</Select.Content>
						</Select.Root>
						{#if specialists.length > 1}
							<Button
								type="button"
								variant="ghost"
								size="icon"
								class="size-8 shrink-0 text-muted-foreground"
								aria-label={`${factories_copy.remove_member}: ${label}`}
								onclick={() =>
									(specialists = specialists.filter(
										(item) => item.key !== specialist.key,
									))}
							>
								<XIcon />
							</Button>
						{/if}
					</div>
				{/each}
			</div>
			<Button
				type="button"
				variant="outline"
				size="sm"
				class="justify-self-start"
				onclick={() =>
					specialists.push({
						key: next_key++,
						agent_id: 'preset:member',
					})}
			>
				<PlusIcon />
				{factories_copy.add_member}
			</Button>
		</Popover.Content>
	</Popover.Root>
{/snippet}

<form
	onsubmit={submit}
	novalidate
	aria-busy={pending}
	class="rounded-xl border bg-card shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
>
	<label class="sr-only" for="{id}-name">{factories_copy.name}</label>
	<input
		bind:this={name_input}
		bind:value={name}
		id="{id}-name"
		autocomplete="off"
		placeholder={factories_copy.name}
		class="block w-full bg-transparent px-4 pt-3 text-base font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground"
	/>
	<label class="sr-only" for="{id}-brief">
		{factories_copy.brief}
	</label>
	<textarea
		bind:value={description}
		id="{id}-brief"
		rows="3"
		placeholder={factories_copy.brief_placeholder}
		class="block field-sizing-content max-h-60 min-h-20 w-full resize-none bg-transparent px-4 pt-2 text-base outline-none placeholder:text-muted-foreground md:text-sm"
		onkeydown={on_keydown}></textarea>
	{#if failure}
		<p role="alert" class="px-4 pt-1 text-sm text-destructive">
			{failure}
		</p>
	{/if}

	<div class="flex flex-wrap items-center gap-1 px-2 pt-1 pb-2">
		<ModelPicker
			{models}
			value={model_id}
			onselect={(selected) => (model_override = selected)}
		/>

		{#if starters.length > 0}
			<Select.Root type="single" bind:value={start_from}>
				<Select.Trigger
					size="sm"
					class="max-w-56 border-0 text-muted-foreground shadow-none"
					aria-label={factory_starters_copy.pick}
				>
					<span class="truncate">
						{factory_starters_copy.pick}:
						{starter?.name ?? factory_starters_copy.builtin}
					</span>
				</Select.Trigger>
				<Select.Content>
					<Select.Item
						value="presets"
						label={factory_starters_copy.builtin}
					/>
					{#each starters as item (item.id)}
						<Select.Item value={item.id} label={item.name} />
					{/each}
				</Select.Content>
			</Select.Root>
		{/if}

		{#if starter}
			<span
				class="inline-flex items-center gap-1.5 px-2 text-sm text-muted-foreground"
				title={factory_starters_copy.team_hint}
			>
				<UsersIcon class="size-4" />
				{factories_copy.team_summary(starter.members.length - 1)}
			</span>
		{:else}
			{@render team_picker()}
		{/if}

		<Button
			type="submit"
			size="sm"
			class="ms-auto"
			disabled={!can_submit}
		>
			{#if pending}<LoaderCircleIcon class="animate-spin" />{/if}
			{pending ? factories_copy.creating : factories_copy.create}
		</Button>
	</div>
</form>
