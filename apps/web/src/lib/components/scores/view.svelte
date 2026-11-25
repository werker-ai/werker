<script lang="ts">
	import StatTile from '#lib/components/observability/stat-tile.svelte';
	import DefinitionCard from '#lib/components/scores/definition-card.svelte';
	import DefinitionForm from '#lib/components/scores/definition-form.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { scores_copy as copy } from '#lib/messaging.js';
	import { money, percent } from '#lib/observability-format.js';
	import {
		get_score_targets,
		get_scores,
		save_score,
		score_past_runs,
	} from '#lib/scores.remote.js';
	import type {
		ObservabilityRange,
		ScoreDefinition,
		ScoreDefinitionInput,
	} from '@werkerai/domain';

	/**
	 * Observability → Scores: each definition with its pass rate over
	 * the range and its failing runs. Adding and editing a definition
	 * are in a sheet, for those who may change the tenant's settings.
	 */
	let {
		range,
		can_edit = false,
	}: { range: ObservabilityRange; can_edit?: boolean } = $props();

	const summaries = $derived(await get_scores(range));

	const passed = $derived(
		summaries.reduce((sum, item) => sum + item.passed, 0),
	);

	const failed = $derived(
		summaries.reduce((sum, item) => sum + item.failed, 0),
	);

	const not_scored = $derived(
		summaries.reduce((sum, item) => sum + item.not_scored, 0),
	);

	const cost = $derived(
		summaries.reduce((sum, item) => sum + item.cost_usd, 0),
	);

	// The definition in the sheet: one to edit, or `new`.
	let editing = $state<ScoreDefinition | 'new' | null>(null);

	async function save(input: ScoreDefinitionInput) {
		await save_score({
			id: editing && editing !== 'new' ? editing.id : null,
			...input,
		});
		editing = null;
		await get_scores(range).refresh();
	}

	async function backfill(definition_id: string, count: number) {
		const queued = await score_past_runs({ definition_id, count });

		await get_scores(range).refresh();

		return queued;
	}
</script>

<div class="grid gap-4">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<p class="max-w-3xl text-sm text-muted-foreground">
			{copy.description}
		</p>
		{#if can_edit}
			<Button size="sm" onclick={() => (editing = 'new')}>
				{copy.add}
			</Button>
		{/if}
	</div>

	<section class="grid grid-cols-2 gap-4 lg:grid-cols-3">
		<StatTile
			label={copy.pass_rate}
			value={passed + failed > 0
				? percent(passed, passed + failed)
				: '—'}
			detail={passed + failed > 0
				? copy.scored_detail(passed, failed)
				: copy.no_verdicts}
		/>
		<StatTile
			label={copy.scored}
			value={String(passed + failed)}
			detail={not_scored > 0
				? copy.not_scored_count(not_scored)
				: undefined}
		/>
		<StatTile
			label={copy.judging_cost}
			value={money(cost)}
			detail={copy.judging_cost_detail}
		/>
	</section>

	{#each summaries as summary (summary.definition.id)}
		<DefinitionCard
			{summary}
			{can_edit}
			onedit={() => (editing = summary.definition)}
			onbackfill={(count) => backfill(summary.definition.id, count)}
		/>
	{/each}
</div>

<Sheet.Root
	bind:open={
		() => editing !== null,
		(open) => {
			if (!open) editing = null;
		}
	}
>
	<Sheet.Content class="w-full gap-0 sm:max-w-[min(56rem,70vw)]">
		{#if editing}
			<Sheet.Header class="border-b">
				<Sheet.Title>
					{editing === 'new' ? copy.new_title : copy.edit_title}
				</Sheet.Title>
				<Sheet.Description>{copy.form_description}</Sheet.Description>
			</Sheet.Header>
			<div class="min-h-0 flex-1 overflow-y-auto p-4">
				{#key editing}
					<DefinitionForm
						definition={editing === 'new' ? null : editing}
						targets={await get_score_targets()}
						onsave={save}
						oncancel={() => (editing = null)}
					/>
				{/key}
			</div>
		{/if}
	</Sheet.Content>
</Sheet.Root>
