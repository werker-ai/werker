<!-- Ported from my-pi's pi-observability (views/sessions-view.svelte); a session there is a run here, and a project a workflow or agent. -->
<script lang="ts">
	import RunsTable from '#lib/components/observability/runs-table.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import { money } from '#lib/observability/format.js';
	import { get_overview } from '#lib/remote/observability.remote.js';
	import type {
		ObservabilityRange,
		RunStats,
	} from '@werkerai/domain';
	import * as Card from '@werkerai/ui/card';
	import * as Select from '@werkerai/ui/select';

	let {
		range,
		time_zone,
	}: { range: ObservabilityRange; time_zone: string } = $props();

	const all = '__all__';

	let group = $state(all);

	const runs = $derived(
		(await get_overview({ range, time_zone })).runs,
	);

	const group_of = (run: RunStats) =>
		run.workflow_name ?? run.agent_name ?? '';

	const groups = $derived(
		[...new Set(runs.map(group_of).filter(Boolean))].sort(),
	);

	// The table searches what is shown; the group narrows what it is given.
	const visible = $derived(
		runs.filter((run) => group === all || group_of(run) === group),
	);

	const visible_cost = $derived(
		visible.reduce((sum, run) => sum + run.cost_usd, 0),
	);
</script>

<div class="grid gap-4">
	<div class="flex flex-wrap items-center gap-2">
		<Select.Root type="single" bind:value={group}>
			<Select.Trigger class="w-56" aria-label={copy.group}>
				{group === all ? copy.all_groups : group}
			</Select.Trigger>
			<Select.Content>
				<Select.Item value={all} label={copy.all_groups} />
				{#each groups as name (name)}
					<Select.Item value={name} label={name} />
				{/each}
			</Select.Content>
		</Select.Root>
		<p class="ml-auto text-sm text-muted-foreground">
			{copy.runs_summary(visible.length, money(visible_cost))}
		</p>
	</div>

	<Card.Root class="py-0">
		<Card.Content class="px-0">
			<RunsTable runs={visible} />
		</Card.Content>
	</Card.Root>
</div>
