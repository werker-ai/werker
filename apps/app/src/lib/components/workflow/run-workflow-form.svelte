<script lang="ts">
	import ModelPicker from '#lib/components/model-picker.svelte';
	import { workflows_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import {
		run_agent,
		run_workflow,
	} from '#lib/remote/workflows.remote.js';
	import PlayIcon from '@lucide/svelte/icons/play';
	import type { RunModel } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';

	type Props = {
		workflow_id?: string;
		agent_id?: string;
		/** Chat models the workspace's connections offer, oldest first. */
		models: readonly RunModel[];
		step_count: number;
		/** Unsaved builder changes: running would use the saved steps. */
		dirty?: boolean;
		/** The model it last ran on; used first while it is offered. */
		last_model?: string | undefined;
	};

	let {
		workflow_id,
		agent_id,
		models,
		step_count,
		dirty = false,
		last_model,
	}: Props = $props();

	// Agents and workflows share model selection and execution controls.
	const run_form = $derived(
		agent_id
			? run_agent.for(agent_id)
			: run_workflow.for(workflow_id ?? ''),
	);

	const dirty_reason_id = $props.id();

	const fields = $derived(run_form.fields);

	// No default model setting yet: the one it last ran on, else the
	// first offered.
	const model_id = $derived(
		fields.model_id.value() ||
			(models.find((offered) => offered.id === last_model)?.id ??
				models[0]?.id ??
				''),
	);

	const model = $derived(models.find((m) => m.id === model_id));
</script>

<form {...run_form} class="flex flex-wrap items-center gap-2">
	{#if agent_id}
		<input
			{...run_agent
				.for(agent_id)
				.fields.agent_id.as('hidden', agent_id)}
		/>
	{:else}
		<input
			{...run_workflow
				.for(workflow_id ?? '')
				.fields.workflow_id.as('hidden', workflow_id ?? '')}
		/>
	{/if}
	<input {...fields.model_id.as('hidden', model_id)} />
	<ModelPicker
		{models}
		value={model_id}
		variant="outline"
		onselect={(id) => fields.model_id.set(id)}
	/>
	<Button
		type="submit"
		size="sm"
		aria-describedby={dirty ? dirty_reason_id : undefined}
		disabled={dirty ||
			!model ||
			step_count === 0 ||
			run_form.pending > 0}
	>
		<PlayIcon />
		{run_form.pending > 0
			? workflows_copy.running
			: workflows_copy.run}
	</Button>
	{#if dirty}
		<p
			id={dirty_reason_id}
			class="basis-full text-sm text-muted-foreground"
			transition:slide_open
		>
			{workflows_copy.save_before_run}
		</p>
	{/if}
</form>
{#if models.length === 0}
	<Alert.Root class="basis-full">
		<Alert.Description>{workflows_copy.no_models}</Alert.Description>
	</Alert.Root>
{/if}
{#each fields.issues() ?? [] as issue, index (index)}
	<Alert.Root variant="destructive" class="basis-full">
		<Alert.Description>{issue.message}</Alert.Description>
	</Alert.Root>
{/each}
