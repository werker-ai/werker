<!-- Werker: what a run cost, in three parts, per step and per model. -->
<script lang="ts">
	import CostPart from '#lib/components/observability/cost-part.svelte';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		duration,
		money,
		number_crunch,
	} from '#lib/observability-format.js';
	import type { RunTrace, StepTotals } from '@werkerai/domain';

	let {
		trace,
		step_names,
	}: { trace: RunTrace; step_names: readonly string[] } = $props();

	const cost = $derived(trace.cost);

	const span_cost = $derived(
		trace.steps.reduce((sum, step) => sum + step.cost_usd, 0),
	);

	// run_usage is the run's total; say so when the turns differ from it.
	const differs = $derived(
		trace.usage_tokens > 0 &&
			Math.abs(span_cost - trace.usage_cost) >
				Math.max(0.0001, trace.usage_cost * 0.01),
	);

	const step_label = (step: StepTotals) => {
		if (step.conversation_kind === 'generation')
			return copy.generation;

		if (step.step_position === null) return copy.outside_steps;

		return copy.step_label(
			step.step_position,
			step_names[step.step_position] ?? copy.step,
			step.step_resume ?? 0,
		);
	};

	const sandbox_amount = $derived(
		cost.sandbox_seconds > 0
			? copy.seconds(number_crunch(Math.round(cost.sandbox_seconds)))
			: null,
	);

	const calls_amount = $derived(
		cost.service_calls > 0
			? copy.calls_count(cost.service_calls)
			: null,
	);
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{copy.run_cost}</Card.Title>
		<Card.Description>{copy.run_cost_note}</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-4">
		<dl
			class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm sm:max-w-md"
		>
			<dt class="text-muted-foreground">{copy.model_calls}</dt>
			<dd class="text-right tabular-nums">
				{money(cost.model_cost)}
			</dd>
			<dt class="text-muted-foreground">{copy.sandbox_time}</dt>
			<dd class="text-right tabular-nums">
				<CostPart cost={cost.sandbox_cost} amount={sandbox_amount} />
			</dd>
			<dt class="text-muted-foreground">{copy.service_calls}</dt>
			<dd class="text-right tabular-nums">
				<CostPart cost={cost.service_cost} amount={calls_amount} />
			</dd>
			{#each trace.services as service (service.service)}
				<dt class="pl-3 font-mono text-xs text-muted-foreground">
					{service.service}
				</dt>
				<dd class="text-right text-xs tabular-nums">
					<CostPart
						cost={service.cost}
						amount={copy.calls_count(service.calls)}
					/>
				</dd>
			{/each}
			<dt class="border-t pt-1.5 font-medium">{copy.total}</dt>
			<dd class="border-t pt-1.5 text-right font-medium tabular-nums">
				{money(cost.total)}
			</dd>
		</dl>
		{#if !cost.complete}
			<p class="text-xs text-muted-foreground">{copy.incomplete}</p>
		{/if}
		{#if differs}
			<Alert.Root>
				<Alert.Description>
					{copy.usage_differs(
						money(span_cost),
						money(trace.usage_cost),
					)}
				</Alert.Description>
			</Alert.Root>
		{/if}

		{#if trace.steps.length > 0}
			<section class="grid gap-2">
				<h3 class="text-sm font-medium">{copy.per_step}</h3>
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>{copy.step}</Table.Head>
							<Table.Head class="text-right">{copy.turns}</Table.Head>
							<Table.Head class="hidden text-right sm:table-cell"
								>{copy.tokens}</Table.Head
							>
							<Table.Head class="text-right"
								>{copy.model_time}</Table.Head
							>
							<Table.Head class="text-right"
								>{copy.tool_time}</Table.Head
							>
							<Table.Head class="text-right">{copy.cost}</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each trace.steps as step (`${step.conversation_kind}:${step.step_resume}:${step.step_position}`)}
							<Table.Row>
								<Table.Cell class="max-w-64 truncate"
									>{step_label(step)}</Table.Cell
								>
								<Table.Cell class="text-right tabular-nums">
									{step.turns}
									{#if step.errors > 0}
										<span class="text-destructive"
											>· {copy.failed_count(step.errors)}</span
										>
									{/if}
								</Table.Cell>
								<Table.Cell
									class="hidden text-right tabular-nums sm:table-cell"
									>{number_crunch(
										step.input_tokens + step.output_tokens,
									)}</Table.Cell
								>
								<Table.Cell class="text-right tabular-nums"
									>{duration(step.model_ms)}</Table.Cell
								>
								<Table.Cell class="text-right tabular-nums"
									>{duration(step.tool_ms)}</Table.Cell
								>
								<Table.Cell class="text-right tabular-nums"
									>{money(step.cost_usd)}</Table.Cell
								>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</section>
		{/if}

		{#if trace.models.length > 0}
			<section class="grid gap-2">
				<h3 class="text-sm font-medium">{copy.per_model}</h3>
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>{copy.model}</Table.Head>
							<Table.Head class="text-right">{copy.turns}</Table.Head>
							<Table.Head class="text-right">{copy.tokens}</Table.Head
							>
							<Table.Head class="text-right"
								>{copy.model_time}</Table.Head
							>
							<Table.Head class="text-right">{copy.cost}</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each trace.models as model (model.model)}
							<Table.Row>
								<Table.Cell class="font-mono text-xs"
									>{model.model}</Table.Cell
								>
								<Table.Cell class="text-right tabular-nums"
									>{model.turns}</Table.Cell
								>
								<Table.Cell class="text-right tabular-nums"
									>{number_crunch(
										model.input_tokens + model.output_tokens,
									)}</Table.Cell
								>
								<Table.Cell class="text-right tabular-nums"
									>{duration(model.model_ms)}</Table.Cell
								>
								<Table.Cell class="text-right tabular-nums"
									>{money(model.cost_usd)}</Table.Cell
								>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</section>
		{/if}
	</Card.Content>
</Card.Root>
