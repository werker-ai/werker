<script lang="ts">
	import FailingRuns from '#lib/components/scores/failing-runs.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { scores_copy as copy } from '#lib/messaging.js';
	import { money, percent } from '#lib/observability-format.js';
	import {
		score_backfill_limit,
		type ScoreSummary,
	} from '@werkerai/domain';

	/**
	 * One score definition over the selected period: its pass rate, how
	 * many runs were scored, and the runs that failed with the judge's
	 * reason. Editing and scoring past runs are for those who may.
	 */
	let {
		summary,
		can_edit = false,
		onedit,
		onbackfill,
	}: {
		summary: ScoreSummary;
		can_edit?: boolean;
		onedit?: () => void;
		/** Puts the last `count` runs up for scoring; resolves to how many were queued. */
		onbackfill?: (count: number) => Promise<number>;
	} = $props();

	const definition = $derived(summary.definition);
	const scored = $derived(summary.passed + summary.failed);

	const scope = $derived(
		definition.scope_kind === 'all'
			? copy.scope.all
			: copy.scope_of(
					copy.target[definition.scope_kind],
					definition.scope_name,
				),
	);

	let count = $state(20);
	let pending = $state(false);
	let notice = $state('');

	async function backfill() {
		if (!onbackfill) return;
		pending = true;
		notice = '';

		try {
			notice = copy.past_runs_queued(await onbackfill(Number(count)));
		} catch (failure) {
			notice = failure_message(failure);
		} finally {
			pending = false;
		}
	}
</script>

<Card.Root class="gap-4 pb-0">
	<Card.Header>
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="grid min-w-0 gap-1">
				<Card.Title class="flex flex-wrap items-center gap-2">
					{definition.name}
					{#if !definition.enabled}
						<Badge variant="outline">{copy.off}</Badge>
					{/if}
				</Card.Title>
				<Card.Description>{definition.question}</Card.Description>
				<p class="text-xs text-muted-foreground">
					{scope} · {copy.sample(definition.sample_percent)}
				</p>
			</div>
			<div class="grid justify-items-end gap-0.5 text-right">
				<p
					class="text-2xl font-semibold tracking-tight tabular-nums"
					aria-label={copy.pass_rate}
				>
					{scored > 0 ? percent(summary.passed, scored) : '—'}
				</p>
				<p class="text-xs text-muted-foreground">
					{scored > 0
						? copy.passed_of(summary.passed, scored)
						: copy.no_verdicts}
				</p>
			</div>
		</div>
		{#if summary.not_scored > 0 || summary.queued > 0 || summary.cost_usd > 0}
			<p class="text-xs text-muted-foreground">
				{[
					summary.queued > 0 ? copy.waiting(summary.queued) : null,
					summary.not_scored > 0
						? copy.not_scored_count(summary.not_scored)
						: null,
					summary.cost_usd > 0
						? copy.judge_cost(money(summary.cost_usd))
						: null,
				]
					.filter(Boolean)
					.join(' · ')}
			</p>
		{/if}
		{#if can_edit}
			<div class="flex flex-wrap items-center gap-2 text-sm">
				<Button
					variant="outline"
					size="sm"
					aria-label={copy.edit_label(definition.name)}
					onclick={() => onedit?.()}
				>
					{copy.edit}
				</Button>
				<form
					class="flex flex-wrap items-center gap-2"
					onsubmit={(event) => {
						event.preventDefault();
						void backfill();
					}}
				>
					<span class="text-muted-foreground">{copy.past_runs}</span>
					<Input
						type="number"
						min="1"
						max={score_backfill_limit}
						required
						class="h-8 w-20"
						aria-label={copy.past_runs_label(definition.name)}
						bind:value={count}
					/>
					<span class="text-muted-foreground"
						>{copy.past_runs_unit}</span
					>
					<Button
						type="submit"
						variant="outline"
						size="sm"
						disabled={pending}
					>
						{pending ? copy.past_runs_going : copy.past_runs_go}
					</Button>
				</form>
				{#if notice}
					<span class="text-muted-foreground" role="status">
						{notice}
					</span>
				{/if}
			</div>
		{/if}
	</Card.Header>
	<Card.Content class="border-t px-0">
		<h3
			class="px-4 pt-3 text-xs font-medium text-muted-foreground uppercase"
		>
			{copy.failing_runs}
		</h3>
		<FailingRuns failures={summary.failures} />
	</Card.Content>
</Card.Root>
