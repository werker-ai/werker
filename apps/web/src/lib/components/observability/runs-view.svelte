<!-- Ported from my-pi's pi-observability (views/sessions-view.svelte); a session there is a run here, and a project a workflow or agent. -->
<script lang="ts">
	import RunsTable from '#lib/components/observability/runs-table.svelte';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { observability_copy as copy } from '#lib/messaging.js';
	import { money } from '#lib/observability-format.js';
	import { get_overview } from '#lib/observability.remote.js';
	import { run_title } from '#lib/run/feed.js';
	import SearchIcon from '@lucide/svelte/icons/search';
	import type {
		ObservabilityRange,
		RunStats,
	} from '@werkerai/domain';

	let {
		range,
		time_zone,
	}: { range: ObservabilityRange; time_zone: string } = $props();

	const all = '__all__';

	let query = $state('');
	let group = $state(all);

	const runs = $derived(
		(await get_overview({ range, time_zone })).runs,
	);

	const group_of = (run: RunStats) =>
		run.workflow_name ?? run.agent_name ?? '';

	const groups = $derived(
		[...new Set(runs.map(group_of).filter(Boolean))].sort(),
	);

	const visible = $derived.by(() => {
		const needle = query.trim().toLowerCase();

		return runs.filter(
			(run) =>
				(group === all || group_of(run) === group) &&
				(!needle ||
					[run_title(run), run.run_id, run.model ?? '']
						.join(' ')
						.toLowerCase()
						.includes(needle)),
		);
	});

	const visible_cost = $derived(
		visible.reduce((sum, run) => sum + run.cost_usd, 0),
	);
</script>

<div class="grid gap-4">
	<div class="flex flex-wrap items-center gap-2">
		<div class="relative w-full max-w-sm">
			<SearchIcon
				class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
			/>
			<Input
				bind:value={query}
				placeholder={copy.search_runs}
				aria-label={copy.search_runs_label}
				class="pl-8"
			/>
		</div>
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
