<!-- One member's editor, for a team member or a role preset: name, instructions and responsibilities in text boxes that grow, the searchable model picker, tools as toggles with what each does (only those the workspace has), and a preview of what a new member is told. Save is off until something changed. -->
<script lang="ts">
	import ModelPicker from '#lib/components/model-picker.svelte';
	import type { MemberInput } from '#lib/factory/starter.js';
	import {
		teams_copy as copy,
		factories_copy,
	} from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import type { RunModel } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Collapsible from '@werkerai/ui/collapsible';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import { Textarea } from '@werkerai/ui/textarea';
	import { Toggle } from '@werkerai/ui/toggle';
	import { untrack, type Snippet } from 'svelte';

	let {
		member,
		models,
		tools,
		prompt,
		save,
		cancel,
		footer,
	}: {
		member: Readonly<MemberInput>;
		models: readonly RunModel[];
		/** The member tools the workspace has, by name. */
		tools: readonly string[];
		/** The room's conversation prompt a member is given each turn. */
		prompt: string;
		save: (input: MemberInput) => Promise<void>;
		cancel?: () => void;
		/** More actions beside Save, such as Reset to built-in. */
		footer?: Snippet;
	} = $props();

	const id = $props.id();
	const initial = untrack(() => member);
	let name = $state(initial.name);
	let instructions = $state(initial.instructions);
	let responsibilities = $state(initial.responsibilities);
	let model_id = $state(initial.model_id);
	let allowed = $state([...initial.allowed_tools]);
	let pending = $state(false);
	let failure = $state('');
	let told_open = $state(false);

	// Tools the member has that the workspace no longer offers stay shown,
	// so they can be taken away.
	const shown_tools = $derived([
		...new Set([...tools, ...initial.allowed_tools]),
	]);

	const input = $derived<MemberInput>({
		name: name.trim(),
		instructions: instructions.trim(),
		responsibilities: responsibilities.trim(),
		model_id,
		allowed_tools: shown_tools.filter((tool) =>
			allowed.includes(tool),
		),
	});

	const changed = $derived(
		JSON.stringify(input) !==
			JSON.stringify({
				name: member.name.trim(),
				instructions: member.instructions.trim(),
				responsibilities: member.responsibilities.trim(),
				model_id: member.model_id,
				allowed_tools: shown_tools.filter((tool) =>
					member.allowed_tools.includes(tool),
				),
			}),
	);

	const told = $derived(
		[prompt.trim(), instructions.trim()].filter(Boolean).join('\n\n'),
	);

	function toggle(tool: string, on: boolean) {
		allowed = on
			? [...allowed, tool]
			: allowed.filter((each) => each !== tool);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		failure = '';

		if (
			!input.name ||
			!input.instructions ||
			!input.responsibilities ||
			!input.model_id
		) {
			failure = factories_copy.required;

			return;
		}

		pending = true;

		try {
			await save(input);
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

<form
	onsubmit={submit}
	novalidate
	class="flex flex-col gap-4 text-sm"
>
	{#if failure}
		<p role="alert" class="text-destructive">{failure}</p>
	{/if}
	<Field.Field>
		<Field.Label for="{id}-name"
			>{factories_copy.member_name}</Field.Label
		>
		<Input id="{id}-name" autocomplete="off" bind:value={name} />
	</Field.Field>
	<Field.Field>
		<Field.Label for="{id}-responsibilities">
			{factories_copy.responsibilities}
		</Field.Label>
		<Textarea
			id="{id}-responsibilities"
			class="field-sizing-content max-h-60 min-h-12"
			bind:value={responsibilities}
		/>
		<Field.Description>
			{factories_copy.responsibilities_hint}
		</Field.Description>
	</Field.Field>
	<Field.Field>
		<Field.Label for="{id}-instructions">
			{factories_copy.instructions}
		</Field.Label>
		<Textarea
			id="{id}-instructions"
			class="field-sizing-content max-h-96 min-h-20"
			bind:value={instructions}
		/>
		<Field.Description
			>{factories_copy.instructions_hint}</Field.Description
		>
	</Field.Field>
	<Field.Field>
		<Field.Label>{copy.model}</Field.Label>
		<div>
			<ModelPicker
				{models}
				value={model_id}
				variant="outline"
				onselect={(selected) => (model_id = selected)}
			/>
		</div>
	</Field.Field>
	<fieldset class="grid gap-2">
		<legend class="font-medium">{copy.tools}</legend>
		<p class="text-muted-foreground">{copy.tools_hint}</p>
		<ul class="grid gap-2">
			{#each shown_tools as tool (tool)}
				<li class="flex items-start gap-3">
					<Toggle
						variant="outline"
						size="sm"
						class="min-w-24 shrink-0"
						pressed={allowed.includes(tool)}
						onPressedChange={(on) => toggle(tool, on)}
					>
						{tool}
					</Toggle>
					<span class="pt-1.5 text-muted-foreground">
						{copy.tool_descriptions.get(tool) ?? ''}
					</span>
				</li>
			{:else}
				<li class="text-muted-foreground">{copy.no_tools}</li>
			{/each}
		</ul>
	</fieldset>
	<Collapsible.Root bind:open={told_open}>
		<Collapsible.Trigger>
			{#snippet child({ props })}
				<Button {...props} type="button" variant="ghost" size="sm">
					<ChevronDownIcon
						class={[
							'transition-transform motion-reduce:transition-none',
							told_open && 'rotate-180',
						]}
					/>
					{copy.told}
				</Button>
			{/snippet}
		</Collapsible.Trigger>
		<Collapsible.Content forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						class="grid gap-2 pt-2"
						transition:slide_open
					>
						<p class="text-muted-foreground">{copy.told_hint}</p>
						<pre
							class="max-h-72 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs wrap-anywhere whitespace-pre-wrap">{told}</pre>
					</div>
				{/if}
			{/snippet}
		</Collapsible.Content>
	</Collapsible.Root>
	<div class="flex flex-wrap items-center gap-2">
		<Button type="submit" size="sm" disabled={pending || !changed}>
			{pending ? copy.saving : copy.save}
		</Button>
		{#if cancel}
			<Button
				type="button"
				variant="ghost"
				size="sm"
				disabled={pending}
				onclick={cancel}
			>
				{copy.cancel}
			</Button>
		{/if}
		{#if !changed}
			<span class="text-xs text-muted-foreground"
				>{copy.unchanged}</span
			>
		{/if}
		{#if footer}
			<div class="ms-auto flex items-center gap-1">
				{@render footer()}
			</div>
		{/if}
	</div>
</form>
