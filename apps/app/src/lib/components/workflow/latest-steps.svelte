<!-- A workflow's steps and how far its latest run got. -->
<script lang="ts">
	import { step_plan } from '#lib/components/item/step-plan.js';
	import RunSteps from '#lib/components/run/run-steps.svelte';
	import { item_copy } from '#lib/messaging.js';
	import {
		get_run_steps,
		get_run_workflow,
	} from '#lib/remote/runs.remote.js';
	import type {
		RunSummary,
		SavedWorkflowStep,
	} from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';

	let {
		steps,
		run,
		linked,
	}: {
		/** The saved steps, shown until it has run. */
		steps: readonly SavedWorkflowStep[];
		run: RunSummary | undefined;
		/** Links to the run; not when its result below does. */
		linked: boolean;
	} = $props();

	// A run keeps its own copy of the steps, which may have changed since.
	const [snapshot, results] = $derived(
		run
			? await Promise.all([
					get_run_workflow(run.id),
					get_run_steps(run.id),
				])
			: [null, []],
	);

	const under = $derived(
		(snapshot?.steps ?? []).length
			? snapshot?.steps.map((step) => step.agent?.name ?? '')
			: steps.map((step) => step.agent_name),
	);

	const plan = $derived(
		step_plan(snapshot?.steps ?? steps, results, run?.status ?? null),
	);
</script>

<Card.Root class="gap-3 py-5">
	<Card.Header class="px-5">
		<Card.Title class="text-base">
			{run ? item_copy.current_run : item_copy.steps}
		</Card.Title>
		{#if run && linked}
			<Card.Action>
				<Button variant="outline" size="sm" href={`/runs/${run.id}`}>
					{item_copy.open_run}
				</Button>
			</Card.Action>
		{/if}
	</Card.Header>
	<Card.Content class="px-5">
		<RunSteps {plan} {under} />
	</Card.Content>
</Card.Root>
