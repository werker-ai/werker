<script lang="ts">
	import type { AgentSummary, Workflow } from '@werkerai/domain';
	import WorkflowEditor from './workflow-editor.svelte';

	let {
		workflow,
		agents,
	}: {
		workflow: Workflow;
		agents: readonly AgentSummary[];
	} = $props();
</script>

<WorkflowEditor {workflow} {agents}>
	{#snippet run(dirty)}
		<span data-testid="run"
			>{dirty ? 'Run: unsaved' : 'Run: saved'}</span
		>
	{/snippet}
</WorkflowEditor>

<!-- Tests load no stylesheet, so the canvas has no height of its own. -->
<style>
	:global(.workflow-canvas) {
		height: 320px;
	}
</style>
