<script lang="ts">
	import AgentSetup from '#lib/components/agent/setup.svelte';
	import EditableTitle from '#lib/components/editable-title.svelte';
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import CurrentRun from '#lib/components/item/current-run.svelte';
	import ItemFiles from '#lib/components/item/files.svelte';
	import LastRun from '#lib/components/item/last-run.svelte';
	import LatestResult from '#lib/components/item/latest-result.svelte';
	import Lifecycle from '#lib/components/item/lifecycle.svelte';
	import { agent_line } from '#lib/components/item/purpose-line.js';
	import ItemRuns from '#lib/components/item/runs.svelte';
	import ItemSide from '#lib/components/item/side.svelte';
	import ItemTabs from '#lib/components/item/tabs.svelte';
	import When from '#lib/components/item/when.svelte';
	import WorkBreakdown from '#lib/components/metrics/work-breakdown.svelte';
	import WorkMetrics from '#lib/components/metrics/work-metrics.svelte';
	import PageColumns from '#lib/components/page/columns.svelte';
	import PageFrame from '#lib/components/page/frame.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import RunWorkflowForm from '#lib/components/workflow/run-workflow-form.svelte';
	import { agents_copy, item_copy, product } from '#lib/messaging.js';
	import { get_projects } from '#lib/remote/projects.remote.js';
	import {
		get_run_detail,
		get_run_models,
	} from '#lib/remote/runs.remote.js';
	import {
		get_agent,
		rename_agent,
		update_agent,
	} from '#lib/remote/workflows.remote.js';
	import { follow_runs } from '#lib/run/follow-runs.js';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';

	const [agent, models] = $derived(
		await Promise.all([
			get_agent(page.params.id ?? ''),
			get_run_models(),
		]),
	);

	// Keep edits and validation local to this agent, including on navigation.
	const fields = $derived(update_agent.for(agent.id).fields);

	const dirty = $derived(
		(fields.instructions.value() ?? agent.instructions).trim() !==
			agent.instructions ||
			(fields.task.value() ?? agent.task).trim() !== agent.task,
	);

	const owner = $derived({ kind: 'agent' as const, id: agent.id });
	const latest = $derived(agent.runs.at(0));

	const finished = $derived(
		agent.runs.find((run) => run.status === 'done'),
	);

	const line = $derived(agent_line(agent.instructions, agent.task));

	const can_edit = $derived(page.data.edit_permissions.agent);

	const tabs = [
		{ value: 'overview', label: item_copy.tab.overview },
		// Kept, so an unsaved edit is still there after another tab.
		{ value: 'setup', label: item_copy.tab.setup, keep: true },
		{ value: 'runs', label: item_copy.tab.runs },
		{ value: 'files', label: item_copy.tab.files },
		{ value: 'performance', label: item_copy.tab.performance },
	];

	onMount(() =>
		follow_runs(() => {
			void get_agent(page.params.id ?? '').refresh();
			void get_projects().refresh();

			if (latest) void get_run_detail(latest.id).refresh();
		}),
	);

	async function rename(name: string) {
		try {
			await rename_agent({ agent_id: agent.id, name });
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		}
	}
</script>

<svelte:head>
	<title>{agent.name} | {product.name}</title>
</svelte:head>

<PageFrame>
	<PageHeader title={agent.name} description={line} one_line>
		{#snippet edit_title()}
			<EditableTitle
				value={agent.name}
				label={agents_copy.rename}
				editable={can_edit}
				required
				save={rename}
			/>
		{/snippet}
		{#snippet facts()}
			<When target={{ agent_id: agent.id }} />
			<LastRun run={latest} />
		{/snippet}
		{#snippet actions()}
			<div class="flex flex-wrap items-center gap-2">
				<Lifecycle kind="agent" id={agent.id} name={agent.name} />
				<HistorySheet
					type="agent"
					id={agent.id}
					can_restore={can_edit}
				/>
				{#if page.data.run_permissions.run_agent}
					<RunWorkflowForm
						agent_id={agent.id}
						{models}
						step_count={1}
						{dirty}
						last_model={latest?.model_id}
					/>
				{/if}
			</div>
		{/snippet}
	</PageHeader>

	{#if latest}
		<CurrentRun run={latest} />
	{/if}

	<!-- Another agent starts with its own edits. -->
	{#key agent.id}
		<ItemTabs {tabs}>
			{#snippet children(tab)}
				{#if tab === 'overview'}
					<PageColumns>
						<LatestResult run={finished} />
						{#snippet side()}
							<ItemSide
								{owner}
								done={agent.brief?.done}
								about={agent.instructions || agent.task}
								runs={agent.runs}
							/>
						{/snippet}
					</PageColumns>
				{:else if tab === 'setup'}
					<AgentSetup {agent} {models} {can_edit} />
				{:else if tab === 'runs'}
					<ItemRuns runs={agent.runs} />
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
