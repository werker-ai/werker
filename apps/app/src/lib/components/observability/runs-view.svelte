<!-- Ported from my-pi's pi-observability (views/sessions-view.svelte); a session there is a run here, and a project a workflow or agent. -->
<script lang="ts">
	import RunsTable from '#lib/components/observability/runs-table.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import { money } from '#lib/observability/format.js';
	import { get_runs } from '#lib/remote/observability.remote.js';
	import {
		first_page,
		type ListQuery,
		type ObservabilityRange,
	} from '@werkerai/domain';
	import * as Card from '@werkerai/ui/card';

	let { range }: { range: ObservabilityRange } = $props();

	// One page at a time: the database searches, filters and sorts, so
	// a search finds a run anywhere in the range.
	let list = $state<ListQuery>(first_page);

	const runs = $derived(await get_runs({ range, list }));
</script>

<div class="grid gap-4">
	<p class="text-sm text-muted-foreground">
		{copy.runs_summary(
			runs.all,
			money(runs.cost_usd),
			copy.ranges[range].toLowerCase(),
		)}
	</p>

	<Card.Root class="py-0">
		<Card.Content class="px-0">
			<RunsTable
				runs={runs.rows}
				remote={{
					query: list,
					page: runs.page,
					total: runs.total,
					all: runs.all,
					options: runs.options,
					onquery: (next) => (list = next),
				}}
			/>
		</Card.Content>
	</Card.Root>
</div>
