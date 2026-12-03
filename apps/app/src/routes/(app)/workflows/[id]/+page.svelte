<script lang="ts">
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import CurrentRun from '#lib/components/item/current-run.svelte';
	import ItemFiles from '#lib/components/item/files.svelte';
	import LastRun from '#lib/components/item/last-run.svelte';
	import LatestResult from '#lib/components/item/latest-result.svelte';
	import Lifecycle from '#lib/components/item/lifecycle.svelte';
	import { workflow_line } from '#lib/components/item/purpose-line.js';
	import ItemRuns from '#lib/components/item/runs.svelte';
	import ItemSide from '#lib/components/item/side.svelte';
	import ItemTabs from '#lib/components/item/tabs.svelte';
	import When from '#lib/components/item/when.svelte';
	import WorkBreakdown from '#lib/components/metrics/work-breakdown.svelte';
	import WorkMetrics from '#lib/components/metrics/work-metrics.svelte';
	import PageColumns from '#lib/components/page/columns.svelte';
	import PageFrame from '#lib/components/page/frame.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import ScheduleCard from '#lib/components/schedule/schedule-card.svelte';
	import WorkflowCanvas from '#lib/components/workflow/canvas/workflow-canvas.svelte';
	import LatestSteps from '#lib/components/workflow/latest-steps.svelte';
	import RunWorkflowForm from '#lib/components/workflow/run-workflow-form.svelte';
	import StepTexts from '#lib/components/workflow/step-texts.svelte';
	import {
		item_copy,
		product,
		workflows_copy,
	} from '#lib/messaging.js';
	import { get_projects } from '#lib/remote/projects.remote.js';
	import {
		get_run_detail,
		get_run_models,
		get_run_steps,
	} from '#lib/remote/runs.remote.js';
	import { get_workflow } from '#lib/remote/workflows.remote.js';
	import { follow_runs } from '#lib/run/follow-runs.js';
	import { page } from '$app/state';
	import PencilRulerIcon from '@lucide/svelte/icons/pencil-ruler';
	import { Button } from '@werkerai/ui/button';
	import { onMount } from 'svelte';

	const [workflow, models] = $derived(
		await Promise.all([
			get_workflow(page.params.id ?? ''),
			get_run_models(),
		]),
	);

	const owner = $derived({
		kind: 'workflow' as const,
		id: workflow.id,
	});

	const latest = $derived(workflow.runs.at(0));

	const finished = $derived(
		workflow.runs.find((run) => run.status === 'done'),
	);

	const can_edit = $derived(page.data.edit_permissions.workflow);

	const tabs = [
		{ value: 'overview', label: item_copy.tab.overview },
		{ value: 'setup', label: item_copy.tab.setup },
		{ value: 'runs', label: item_copy.tab.runs },
		{ value: 'files', label: item_copy.tab.files },
		{ value: 'performance', label: item_copy.tab.performance },
	];

	onMount(() =>
		follow_runs(() => {
			void get_workflow(page.params.id ?? '').refresh();
			void get_projects().refresh();

			if (latest) {
				void get_run_detail(latest.id).refresh();
				void get_run_steps(latest.id).refresh();
			}
		}),
	);

	const canvas_steps = $derived(
		workflow.steps.map((step, index) => ({
			key: `step-${index}`,
			name: step.name,
			agent_name: step.agent_name,
			instructions: step.instructions,
		})),
	);
</script>

<svelte:head>
	<title>{workflow.name} | {product.name}</title>
</svelte:head>

<PageFrame>
	<PageHeader
		title={workflow.name}
		description={workflow_line(workflow)}
		one_line
	>
		{#snippet facts()}
			<When target={{ workflow_id: workflow.id }} />
			<LastRun run={latest} />
		{/snippet}
		{#snippet actions()}
			<div class="flex flex-wrap items-center gap-2">
				<Lifecycle
					kind="workflow"
					id={workflow.id}
					name={workflow.name}
				/>
				<HistorySheet
					type="workflow"
					id={workflow.id}
					can_restore={can_edit}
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
					last_model={latest?.model_id}
				/>
			</div>
		{/snippet}
	</PageHeader>

	{#if latest}
		<CurrentRun run={latest} />
	{/if}

	{#key workflow.id}
		<ItemTabs {tabs}>
			{#snippet children(tab)}
				{#if tab === 'overview'}
					<PageColumns>
						<LatestSteps
							steps={workflow.steps}
							run={latest}
							linked={latest?.id !== finished?.id}
						/>
						<LatestResult run={finished} />
						{#snippet side()}
							<ItemSide
								{owner}
								done={workflow.brief?.done}
								about={workflow.description}
								runs={workflow.runs}
							/>
						{/snippet}
					</PageColumns>
				{:else if tab === 'setup'}
					<div class="grid min-w-0 gap-6">
						<WorkflowCanvas
							title={workflow.name}
							steps={canvas_steps}
						/>
						<div
							class="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]"
						>
							<StepTexts steps={workflow.steps} />
							<ScheduleCard
								target={{ workflow_id: workflow.id }}
								{models}
								{can_edit}
							/>
						</div>
					</div>
				{:else if tab === 'runs'}
					<ItemRuns
						runs={workflow.runs}
						marked={workflow.source_run_id}
						marked_label={workflows_copy.source_run}
					/>
				{:else if tab === 'files'}
					<ItemFiles {owner} />
				{:else}
					<div class="grid gap-6">
						<WorkMetrics scope={owner} />
						<WorkBreakdown scope={owner} />
					</div>
				{/if}
			{/snippet}
		</ItemTabs>
	{/key}
</PageFrame>
