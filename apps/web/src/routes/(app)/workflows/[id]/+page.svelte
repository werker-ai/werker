<script lang="ts">
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import WorkBreakdown from '#lib/components/metrics/work-breakdown.svelte';
	import WorkMetrics from '#lib/components/metrics/work-metrics.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import ScheduleCard from '#lib/components/schedule/schedule-card.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import RunWorkflowForm from '#lib/components/workflow/run-workflow-form.svelte';
	import WorkflowCanvas from '#lib/components/workflow/workflow-canvas.svelte';
	import { product, workflows_copy } from '#lib/messaging.js';
	import { get_run_models } from '#lib/runs.remote.js';
	import { get_workflow } from '#lib/workflows.remote.js';
	import { page } from '$app/state';
	import PencilRulerIcon from '@lucide/svelte/icons/pencil-ruler';

	const [workflow, models] = $derived(
		await Promise.all([
			get_workflow(page.params.id ?? ''),
			get_run_models(),
		]),
	);

	const canvas_steps = $derived(
		workflow.steps.map((step, index) => ({
			key: `step-${index}`,
			name: step.name,
			agent_name: step.agent_name,
			instructions: step.instructions,
		})),
	);

	const date_time = (value: string) =>
		new Date(value).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});
</script>

<svelte:head>
	<title>{workflow.name} | {product.name}</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={workflow.name}
		description={workflow.description}
	>
		{#snippet actions()}
			<div class="flex flex-wrap items-center gap-2">
				<HistorySheet
					type="workflow"
					id={workflow.id}
					can_restore={page.data.edit_permissions.workflow}
				/>
				<Button
					variant="outline"
					size="sm"
					href={`/workflows/${workflow.id}/builder`}
				>
					<PencilRulerIcon />
					{workflows_copy.open_builder}
				</Button>
				<RunWorkflowForm
					workflow_id={workflow.id}
					{models}
					step_count={workflow.steps.length}
				/>
			</div>
		{/snippet}
	</PageHeader>

	<WorkflowCanvas title={workflow.name} steps={canvas_steps} />

	<WorkMetrics scope={{ kind: 'workflow', id: workflow.id }} />

	<WorkBreakdown scope={{ kind: 'workflow', id: workflow.id }} />

	<div class="grid items-start gap-6 xl:grid-cols-2">
		<ScheduleCard
			target={{ workflow_id: workflow.id }}
			{models}
			can_edit={page.data.edit_permissions.workflow}
		/>

		<Card.Root>
			<Card.Header>
				<Card.Title>{workflows_copy.recent_runs}</Card.Title>
			</Card.Header>
			<Card.Content>
				{#if workflow.runs.length === 0}
					<p class="text-sm text-muted-foreground">
						{workflows_copy.no_runs}
					</p>
				{:else}
					<ul class="divide-y rounded-lg border">
						{#each workflow.runs as run (run.id)}
							<li>
								<a
									href={`/runs/${run.id}`}
									class="flex items-center gap-3 px-4 py-3 text-sm hover:bg-accent"
								>
									<RunStatusBadge status={run.status} />
									<span class="flex-1 text-muted-foreground">
										{date_time(run.queued_at)}
									</span>
									{#if run.id === workflow.source_run_id}
										<span class="text-xs text-muted-foreground">
											{workflows_copy.source_run}
										</span>
									{/if}
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</Card.Content>
		</Card.Root>
	</div>
</div>
