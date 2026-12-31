<script lang="ts">
	import RunTrace from '#lib/components/observability/trace/run-trace.svelte';
	import PageColumns from '#lib/components/page/columns.svelte';
	import PageFrame from '#lib/components/page/frame.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import Pending from '#lib/components/page/pending.svelte';
	import RunDetailsCard from '#lib/components/run/details/run-details-card.svelte';
	import NeedsInput from '#lib/components/run/needs-input.svelte';
	import PlanCard from '#lib/components/run/plan-card.svelte';
	import RunResults from '#lib/components/run/results/run-results.svelte';
	import RunWorkarounds from '#lib/components/run/results/run-workarounds.svelte';
	import RunActions from '#lib/components/run/run-actions.svelte';
	import RunAudit from '#lib/components/run/run-audit.svelte';
	import RunBatch from '#lib/components/run/run-batch.svelte';
	import RunEventItem from '#lib/components/run/run-event.svelte';
	import RunInstructions from '#lib/components/run/run-instructions.svelte';
	import RunStatusBadge from '#lib/components/run/run-status-badge.svelte';
	import RunSteps from '#lib/components/run/run-steps.svelte';
	import {
		RunStream,
		stopped,
	} from '#lib/components/run/run-stream.svelte.js';
	import RunScores from '#lib/components/scores/run-scores.svelte';
	import WorkflowCanvas from '#lib/components/workflow/canvas/workflow-canvas.svelte';
	import {
		observability_copy,
		product,
		runs_copy,
	} from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import { get_run_trace } from '#lib/remote/observability.remote.js';
	import {
		run_kind_label,
		type RunPermissions,
	} from '#lib/run/actions.js';
	import { plan_report, run_plan } from '#lib/run/steps.js';
	import type {
		RunDetail,
		RunOutcome,
		WorkflowInput,
	} from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Badge } from '@werkerai/ui/badge';
	import * as Card from '@werkerai/ui/card';
	import * as Empty from '@werkerai/ui/empty';
	import * as Tabs from '@werkerai/ui/tabs';
	import { untrack } from 'svelte';

	let {
		run,
		snapshot,
		permissions,
		can_view_audit = false,
		view: initial_view = 'activity',
		span = null,
		onnavigate,
	}: {
		run: RunDetail;
		snapshot: WorkflowInput | null;
		permissions: RunPermissions;
		/** Shows the run's audit events (the `view:audit` permission). */
		can_view_audit?: boolean;
		/** Activity, or the run's trace. */
		view?: 'activity' | 'trace';
		/** The trace span to open, from the URL. */
		span?: string | null;
		/** Keeps the view and span in the URL, so a link reopens them. */
		onnavigate?: (next: {
			view: 'activity' | 'trace';
			span: string | null;
		}) => void;
	} = $props();

	let view = $state(untrack(() => initial_view));

	// The worker writes the trace as each turn and tool call ends, and
	// the stream says so (`run-trace`): read it again then, and when the
	// run stops.
	const refresh_trace = () => {
		if (view === 'trace') void get_run_trace(run.id).refresh();
	};

	const stream = new RunStream(() => run, refresh_trace);
	const current = $derived<RunOutcome>(stream.live ?? run);
	const finished = $derived(stopped(current.status));
	const plan = $derived(run_plan(stream.events, current.status));

	// Creation's own lines belong to the creation page (/new/[id]).
	const activity = $derived(
		stream.events.filter((event) => event.data?.type !== 'creation'),
	);

	// What the generated plan asked of the platform, once it is saved.
	const report = $derived(plan_report(stream.events));

	// The run's steps with their agents, and how far each got.
	const canvas_steps = $derived(
		(snapshot?.steps ?? plan.steps).map((step, index) => ({
			key: `step-${index}`,
			name: step.name,
			agent_name: snapshot?.steps[index]?.agent?.name ?? null,
			instructions: step.instructions,
			// Plan steps are numbered from 1 and may skip a step.
			state:
				plan.steps.find((planned) => planned.index === index + 1)
					?.state ?? 'pending',
		})),
	);
</script>

<svelte:head>
	<title>{runs_copy.title} | {product.name}</title>
</svelte:head>

<PageFrame {@attach stream.follow}>
	<PageHeader
		title={run.workflow_name ?? run.agent_name ?? run_kind_label(run)}
	>
		{#snippet facts()}
			<RunStatusBadge status={current.status} />
			<RunWorkarounds count={run.worked_around} />
			{#if run.archived_at}
				<Badge variant="outline">{runs_copy.archived}</Badge>
			{/if}
			{#if !finished}
				<span
					class="flex items-center gap-1.5 text-xs text-muted-foreground"
				>
					<span class="relative flex size-2">
						<span
							class="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-75"
						></span>
						<span
							class="relative inline-flex size-2 rounded-full bg-success"
						></span>
					</span>
					{runs_copy.live}
				</span>
			{/if}
			{#if run.workflow_id || run.agent_id}
				<a
					href={
						run.workflow_id
							? `/workflows/${run.workflow_id}`
							: `/agents/${run.agent_id}`
					}
					class="underline underline-offset-4 hover:text-foreground"
				>
					{run.workflow_id
						? runs_copy.saved_workflow
						: runs_copy.saved_agent}
				</a>
			{/if}
		{/snippet}
		{#snippet actions()}
			<RunActions
				run={{ ...run, status: current.status }}
				{permissions}
				archived={run.archived_at !== null}
				onstopped={() => {
					stream.live = {
						...current,
						status: 'cancelled',
						finished_at: new Date().toISOString(),
					};
				}}
			/>
		{/snippet}
	</PageHeader>

	{#if run.is_workflow && canvas_steps.length > 0}
		<!-- The workflow's steps can arrive after the page shows. -->
		<div class="min-w-0" transition:slide_open>
			<WorkflowCanvas
				title={run.workflow_name ?? runs_copy.workflow}
				steps={canvas_steps}
			/>
		</div>
	{/if}

	<Tabs.Root
		bind:value={
			() => view,
			(next) => {
				view = next === 'trace' ? 'trace' : 'activity';
				onnavigate?.({ view, span: null });
			}
		}
		class="creation-rest min-w-0 gap-4"
	>
		<Tabs.List>
			<Tabs.Trigger value="activity">
				{observability_copy.tab_activity}
			</Tabs.Trigger>
			<Tabs.Trigger value="trace">
				{observability_copy.tab_trace}
			</Tabs.Trigger>
		</Tabs.List>
		<Tabs.Content value="activity" class="min-w-0">
			<PageColumns>
				<RunInstructions text={run.instructions} />
				{#if
					current.status === 'needs_input' &&
					current.needs &&
					current.resumes !== undefined
				}
					<NeedsInput
						run_id={run.id}
						needs={current.needs}
						resumes={current.resumes}
						setup={current.setup}
						onanswered={() => stream.restart()}
					/>
				{/if}
				{#if finished}
					<svelte:boundary>
						<RunResults run_id={run.id} result={current.result} />
						<RunBatch run_id={run.id} />
						{#snippet pending()}
							<Pending class="h-40" />
						{/snippet}
					</svelte:boundary>
				{/if}
				<section
					class="grid min-w-0 gap-3"
					aria-labelledby="activity"
				>
					<h2 id="activity" class="text-sm font-medium">
						{runs_copy.activity}
					</h2>
					{#if activity.length === 0}
						<Empty.Root class="border border-dashed">
							<Empty.Header>
								<Empty.Description>
									{finished
										? runs_copy.no_events_finished
										: runs_copy.no_events}
								</Empty.Description>
							</Empty.Header>
						</Empty.Root>
					{:else}
						<ol class="flex min-w-0 flex-col gap-2">
							{#each activity as event (event.id)}
								<li class="flex flex-col">
									<RunEventItem {event} />
								</li>
							{/each}
						</ol>
					{/if}
				</section>
				{#if can_view_audit}
					<RunAudit run_id={run.id} />
				{/if}
				{#snippet side()}
					<aside class="grid min-w-0 gap-4">
						{#if current.error}
							<Alert.Root variant="destructive">
								<Alert.Title>{runs_copy.error}</Alert.Title>
								<Alert.Description class="wrap-anywhere">
									{current.error}
								</Alert.Description>
							</Alert.Root>
						{/if}

						<!-- A workflow's steps are on its canvas above. -->
						{#if
							plan.generating ||
							(plan.steps.length > 0 &&
								!(run.is_workflow && canvas_steps.length > 0))
						}
							<Card.Root class="gap-3 py-4">
								<Card.Header class="px-4">
									<Card.Title class="text-sm">
										{runs_copy.steps}
									</Card.Title>
								</Card.Header>
								<Card.Content class="px-4">
									<RunSteps {plan} />
								</Card.Content>
							</Card.Root>
						{/if}

						{#if
							report &&
							(report.plan.schedule ||
								report.plan.needs.length > 0 ||
								report.plan.unsupported.length > 0 ||
								report.plan.sandbox_image ||
								report.plan.brief?.done.length)
						}
							<PlanCard plan={report.plan} saved={report.saved} />
						{/if}

						<svelte:boundary>
							<RunDetailsCard {run} {current} {finished} />
							{#snippet pending()}
								<Pending class="h-48" />
							{/snippet}
						</svelte:boundary>

						{#if
							current.status === 'done' || current.status === 'failed'
						}
							<svelte:boundary>
								<RunScores run_id={run.id} />
								{#snippet pending()}
									<Pending class="h-24" />
								{/snippet}
							</svelte:boundary>
						{/if}
					</aside>
				{/snippet}
			</PageColumns>
		</Tabs.Content>
		<Tabs.Content value="trace" class="min-w-0">
			{#if view === 'trace'}
				<svelte:boundary>
					<RunTrace
						{run}
						step_names={(snapshot?.steps ?? []).map(
							(step) => step.name,
						)}
						{span}
						on_select={(span_id) =>
							onnavigate?.({ view: 'trace', span: span_id })
						}
					/>
					{#snippet pending()}
						<Pending class="h-96" />
					{/snippet}
				</svelte:boundary>
			{/if}
		</Tabs.Content>
	</Tabs.Root>
</PageFrame>
