<script lang="ts">
	import ModelPicker from '#lib/components/model-picker.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { factories_copy } from '#lib/messaging.js';
	import type { RunModel } from '@werkerai/domain';
	import { untrack } from 'svelte';

	type Tool = 'shell' | 'classify';

	type Settings = {
		name: string;
		instructions: string;
		responsibilities: string;
		model_id: string;
		allowed_tools: Tool[];
	};

	let {
		member,
		models,
		save,
		cancel,
		save_label = factories_copy.save_member,
		tools_hint = factories_copy.tools_notice,
	}: {
		/** A factory member or a role preset: what the form starts from. */
		member: {
			id: string;
			name: string;
			instructions: string;
			responsibilities: string;
			model_id: string;
			allowed_tools: readonly string[];
		};
		models: readonly RunModel[];
		save: (input: Settings) => Promise<void>;
		/** Shows a Cancel button when given. */
		cancel?: () => void;
		save_label?: string;
		tools_hint?: string;
	} = $props();

	const initial = untrack(() => member);
	let name = $state(initial.name);
	let instructions = $state(initial.instructions);
	let model_id = $state(initial.model_id);
	let responsibilities = $state(initial.responsibilities);
	let shell = $state(initial.allowed_tools.includes('shell'));
	let classify = $state(initial.allowed_tools.includes('classify'));
	let pending = $state(false);
	let failure = $state('');

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		failure = '';

		if (
			!name.trim() ||
			!instructions.trim() ||
			!model_id ||
			!responsibilities.trim()
		) {
			failure = factories_copy.required;

			return;
		}

		pending = true;

		try {
			await save({
				name: name.trim(),
				instructions: instructions.trim(),
				model_id,
				responsibilities: responsibilities.trim(),
				allowed_tools: [
					...(shell ? ['shell' as const] : []),
					...(classify ? ['classify' as const] : []),
				],
			});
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
		<p role="alert" class="text-sm text-destructive">
			{failure}
		</p>
	{/if}
	<Field.Field>
		<Field.Label for={`edit-name-${member.id}`}>
			{factories_copy.member_name}
		</Field.Label>
		<Input
			id={`edit-name-${member.id}`}
			autocomplete="off"
			bind:value={name}
		/>
	</Field.Field>
	<Field.Field>
		<Field.Label for={`edit-instructions-${member.id}`}>
			{factories_copy.instructions}
		</Field.Label>
		<Textarea
			id={`edit-instructions-${member.id}`}
			class="max-h-60"
			bind:value={instructions}
		/>
		<Field.Description>
			{factories_copy.instructions_hint}
		</Field.Description>
	</Field.Field>
	<Field.Field>
		<Field.Label for={`edit-responsibilities-${member.id}`}>
			{factories_copy.responsibilities}
		</Field.Label>
		<Textarea
			id={`edit-responsibilities-${member.id}`}
			class="max-h-60"
			bind:value={responsibilities}
		/>
		<Field.Description>
			{factories_copy.responsibilities_hint}
		</Field.Description>
	</Field.Field>
	<Field.Field>
		<Field.Label>{factories_copy.model}</Field.Label>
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
		<legend class="font-medium">{factories_copy.allowed_tools}</legend
		>
		<p class="text-sm text-muted-foreground">{tools_hint}</p>
		<div class="flex items-center gap-2">
			<Checkbox id={`edit-shell-${member.id}`} bind:checked={shell} />
			<label for={`edit-shell-${member.id}`}>
				{factories_copy.shell}
			</label>
		</div>
		<div class="flex items-center gap-2">
			<Checkbox
				id={`edit-classify-${member.id}`}
				bind:checked={classify}
			/>
			<label for={`edit-classify-${member.id}`}>
				{factories_copy.classify}
			</label>
		</div>
	</fieldset>
	<div class="flex gap-2">
		<Button type="submit" size="sm" disabled={pending}>
			{pending ? factories_copy.saving_member : save_label}
		</Button>
		{#if cancel}
			<Button
				type="button"
				variant="ghost"
				size="sm"
				disabled={pending}
				onclick={cancel}
			>
				{factories_copy.cancel_edit}
			</Button>
		{/if}
	</div>
</form>
