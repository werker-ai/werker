<script lang="ts">
	import RunWorkflowForm from '#lib/components/workflow/run-workflow-form.svelte';
	import WorkflowEditor from '#lib/components/workflow/editor/workflow-editor.svelte';
	import { product, workflows_copy } from '#lib/messaging.js';
	import {
		get_run_detail,
		get_run_models,
	} from '#lib/remote/runs.remote.js';
	import {
		get_agents,
		get_workflow,
	} from '#lib/remote/workflows.remote.js';
	import { page } from '$app/state';

	// Loaded here, not in the run form: an await inside the editor's
	// snippet trips a Svelte invariant ("Batch has scheduled effects").
	const [workflow, agents, models] = $derived(
		await Promise.all([
			get_workflow(page.params.id ?? ''),
			get_agents(),
			get_run_models(),
		]),
	);

	const latest = $derived(workflow.runs.at(0));

	const last = $derived(
		latest ? await get_run_detail(latest.id) : undefined,
	);
</script>

<svelte:head>
	<title>
		{workflows_copy.builder} · {workflow.name} | {product.name}
	</title>
</svelte:head>

<!-- Fills the space under the app header, so the canvas gets the rest. -->
<div
	class="flex min-w-0 flex-col p-4 md:p-6 lg:h-[calc(100svh-3.5rem)] lg:min-h-128"
>
	{#key workflow.id}
		<WorkflowEditor {workflow} {agents} fill>
			{#snippet run(dirty)}
				<RunWorkflowForm
					workflow_id={workflow.id}
					{models}
					step_count={workflow.steps.length}
					{dirty}
					last_model={last?.model_id}
				/>
			{/snippet}
		</WorkflowEditor>
	{/key}
</div>
