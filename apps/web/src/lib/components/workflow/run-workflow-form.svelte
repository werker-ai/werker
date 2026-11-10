<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { workflows_copy } from '#lib/messaging.js';
	import { run_agent, run_workflow } from '#lib/workflows.remote.js';
	import PlayIcon from '@lucide/svelte/icons/play';
	import type { RunModel } from '@werkerai/domain';

	type Props = {
		workflow_id?: string;
		agent_id?: string;
		/** Chat models the tenant's connections offer, oldest first. */
		models: readonly RunModel[];
		step_count: number;
		/** Unsaved builder changes: running would use the saved steps. */
		dirty?: boolean;
	};

	let {
		workflow_id,
		agent_id,
		models,
		step_count,
		dirty = false,
	}: Props = $props();

	// Agents and workflows share model selection and execution controls.
	const run_form = $derived(
		agent_id
			? run_agent.for(agent_id)
			: run_workflow.for(workflow_id ?? ''),
	);
	const fields = $derived(run_form.fields);
	// No default model setting yet, so start on the first offered.
	const model_id = $derived(
		fields.model_id.value() || (models[0]?.id ?? ''),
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
	<Select.Root
		type="single"
		value={model_id}
		onValueChange={(value) => fields.model_id.set(value)}
	>
		<Select.Trigger
			size="sm"
			class="max-w-56"
			aria-label={workflows_copy.model}
		>
			{model?.label ?? workflows_copy.model}
		</Select.Trigger>
		<Select.Content>
			{#each models as item (item.id)}
				<Select.Item value={item.id} label={item.label} />
			{/each}
		</Select.Content>
	</Select.Root>
	<Button
		type="submit"
		size="sm"
		title={dirty ? workflows_copy.save_before_run : undefined}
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
