<script lang="ts">
	import RunTrace from '#lib/components/observability/run-trace.svelte';
	import PageColumns from '#lib/components/page-columns.svelte';
	import PageFrame from '#lib/components/page-frame.svelte';
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import NeedsInput from '#lib/components/run/needs-input.svelte';
	import PlanCard from '#lib/components/run/plan-card.svelte';
	import RunActions from '#lib/components/run/run-actions.svelte';
	import RunAudit from '#lib/components/run/run-audit.svelte';
	import RunBatch from '#lib/components/run/run-batch.svelte';
	import RunDetailsCard from '#lib/components/run/run-details-card.svelte';
	import RunEventItem from '#lib/components/run/run-event.svelte';
	import RunInstructions from '#lib/components/run/run-instructions.svelte';
	import RunResults from '#lib/components/run/run-results.svelte';
	import RunSteps from '#lib/components/run/run-steps.svelte';
	import {
		RunStream,
		stopped,
	} from '#lib/components/run/run-stream.svelte.js';
	import RunWorkarounds from '#lib/components/run/run-workarounds.svelte';
	import RunScores from '#lib/components/scores/run-scores.svelte';
	import WorkflowCanvas from '#lib/components/workflow/workflow-canvas.svelte';
	import {
		observability_copy,
		product,
		runs_copy,
	} from '#lib/messaging.js';
	import { get_run_trace } from '#lib/observability.remote.js';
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
	<header class="flex flex-wrap items-start justify-between gap-4">
		<div class="grid min-w-0 flex-1 basis-80 gap-2">
			<div class="flex items-center gap-3">
				<h1 class="text-2xl font-semibold tracking-tight">
					{run.workflow_name ?? run.agent_name ?? run_kind_label(run)}
				</h1>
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
			</div>
			{#if run.workflow_id || run.agent_id}
				<p class="text-sm">
					<span class="text-muted-foreground">
						{run.workflow_id
							? runs_copy.saved_workflow
							: runs_copy.saved_agent}:
					</span>
					<a
						href={run.workflow_id
							? `/workflows/${run.workflow_id}`
							: `/agents/${run.agent_id}`}
						class="font-medium underline-offset-4 hover:underline"
					>
						{run.workflow_name ?? run.agent_name}
					</a>
				</p>
			{/if}
		</div>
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
	</header>

	{#if run.is_workflow && canvas_steps.length > 0}
		<div class="min-w-0">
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
		class="min-w-0 gap-4"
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
				{#if current.status === 'needs_input' && current.needs && current.resumes !== undefined}
					<NeedsInput
						run_id={run.id}
						needs={current.needs}
						resumes={current.resumes}
						setup={current.setup}
						onanswered={() => stream.restart()}
					/>
				{/if}
				{#if finished}
					<RunResults run_id={run.id} result={current.result} />
					<RunBatch run_id={run.id} />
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
						{#if plan.generating || (plan.steps.length > 0 && !(run.is_workflow && canvas_steps.length > 0))}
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

						{#if report && (report.plan.schedule || report.plan.needs.length > 0 || report.plan.unsupported.length > 0 || report.plan.sandbox_image || report.plan.brief?.done.length)}
							<PlanCard plan={report.plan} saved={report.saved} />
						{/if}

						<RunDetailsCard {run} {current} {finished} />

						{#if current.status === 'done' || current.status === 'failed'}
							<RunScores run_id={run.id} />
						{/if}
					</aside>
				{/snippet}
			</PageColumns>
		</Tabs.Content>
		<Tabs.Content value="trace" class="min-w-0">
			{#if view === 'trace'}
				<RunTrace
					{run}
					step_names={(snapshot?.steps ?? []).map(
						(step) => step.name,
					)}
					{span}
					on_select={(span_id) =>
						onnavigate?.({ view: 'trace', span: span_id })}
				/>
			{/if}
		</Tabs.Content>
	</Tabs.Root>
</PageFrame>
