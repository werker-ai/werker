<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { scores_copy as copy } from '#lib/messaging.js';
	import { money } from '#lib/observability/format.js';
	import type { RunScore } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import * as Card from '@werkerai/ui/card';

	/** A run's verdicts: each score's answer, the judge's reason and who judged. */
	let { scores }: { scores: readonly RunScore[] } = $props();

	const variants = {
		pass: 'secondary',
		fail: 'destructive',
		not_scored: 'outline',
		queued: 'outline',
	} as const;

	// Who judged, and what the judge's own call cost: never the run's cost.
	const judged = (score: RunScore) =>
		[
			score.judge ? copy.judged_by(score.judge) : null,
			score.cost_usd ? copy.judge_cost(money(score.cost_usd)) : null,
		]
			.filter(Boolean)
			.join(' · ');
</script>

{#if scores.length > 0}
	<Card.Root class="gap-3 py-4">
		<Card.Header class="px-4">
			<Card.Title class="text-sm">{copy.run_title}</Card.Title>
		</Card.Header>
		<Card.Content class="px-4">
			<ul class="grid gap-3">
				{#each scores as score (score.definition_id)}
					<li class="grid gap-1 text-sm">
						<div class="flex items-center justify-between gap-2">
							<Hint
								class="min-w-0 truncate font-medium"
								text={score.question}
							>
								{score.definition_name}
							</Hint>
							<Badge variant={variants[score.status]}>
								{copy.status[score.status]}
							</Badge>
						</div>
						<p class="wrap-break-word text-muted-foreground">
							{score.status === 'queued'
								? copy.queued_reason
								: (score.reason ?? copy.no_reason)}
						</p>
						{#if judged(score)}
							<p
								class="text-xs wrap-break-word text-muted-foreground"
							>
								{judged(score)}
							</p>
						{/if}
					</li>
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>
{/if}
