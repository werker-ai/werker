<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { factories_copy } from '#lib/messaging.js';
	import type { FactoryMember } from '@werkerai/domain';
	import { untrack } from 'svelte';

	let {
		member,
		models,
		save,
		cancel,
	}: {
		member: FactoryMember;
		models: { id: string; name: string }[];
		save: (input: {
			model_id: string;
			responsibilities: string;
			allowed_tools: ('shell' | 'classify')[];
		}) => Promise<void>;
		cancel: () => void;
	} = $props();

	const initial = untrack(() => member);
	let model_id = $state(initial.model_id);
	let responsibilities = $state(initial.responsibilities);
	let shell = $state(initial.allowed_tools.includes('shell'));
	let classify = $state(initial.allowed_tools.includes('classify'));
	let pending = $state(false);
	let failure = $state('');

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		failure = '';

		if (!model_id || !responsibilities.trim()) {
			failure = factories_copy.required;

			return;
		}

		pending = true;

		try {
			await save({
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

<form onsubmit={submit} novalidate class="flex flex-col gap-4">
	{#if failure}
		<p role="alert" class="text-destructive">
			{failure}
		</p>
	{/if}
	<Field.Field>
		<Field.Label>{factories_copy.model}</Field.Label>
		<Select.Root type="single" bind:value={model_id}>
			<Select.Trigger aria-label={factories_copy.model}>
				{models.find((model) => model.id === model_id)?.name ??
					model_id}
			</Select.Trigger>
			<Select.Content>
				{#each models as model (model.id)}
					<Select.Item value={model.id} label={model.name} />
				{/each}
			</Select.Content>
		</Select.Root>
	</Field.Field>
	<Field.Field>
		<Field.Label for={`edit-responsibilities-${member.id}`}>
			{factories_copy.responsibilities}
		</Field.Label>
		<Textarea
			id={`edit-responsibilities-${member.id}`}
			bind:value={responsibilities}
		/>
	</Field.Field>
	<fieldset class="grid gap-2">
		<legend>{factories_copy.allowed_tools}</legend>
		<p class="text-sm text-muted-foreground">
			{factories_copy.tools_notice}
		</p>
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
		<Button type="submit" disabled={pending}>
			{pending
				? factories_copy.saving_member
				: factories_copy.save_member}
		</Button>
		<Button
			type="button"
			variant="outline"
			disabled={pending}
			onclick={cancel}>{factories_copy.cancel_edit}</Button
		>
	</div>
</form>
