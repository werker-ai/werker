<script lang="ts">
	import { runs_copy } from '#lib/messaging.js';
	import type { RunPlan, StepState } from '#lib/run/steps.js';
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import CircleDashedIcon from '@lucide/svelte/icons/circle-dashed';
	import CircleXIcon from '@lucide/svelte/icons/circle-x';
	import LoaderIcon from '@lucide/svelte/icons/loader';
	import MessageCircleQuestionMarkIcon from '@lucide/svelte/icons/message-circle-question-mark';
	import SkipForwardIcon from '@lucide/svelte/icons/skip-forward';

	let {
		plan,
		under,
	}: {
		plan: RunPlan;
		/** A line under each step in place of its task, in step order. */
		under?: readonly string[];
	} = $props();

	const icons: Record<StepState, typeof CircleCheckIcon> = {
		pending: CircleDashedIcon,
		running: LoaderIcon,
		done: CircleCheckIcon,
		failed: CircleXIcon,
		needs_input: MessageCircleQuestionMarkIcon,
		cancelled: CircleDashedIcon,
		skipped: SkipForwardIcon,
	};

	const colours: Record<StepState, string> = {
		pending: 'text-muted-foreground',
		running: 'animate-spin text-foreground',
		done: 'text-success',
		failed: 'text-destructive',
		needs_input: 'text-warning',
		cancelled: 'text-muted-foreground',
		skipped: 'text-muted-foreground',
	};
</script>

{#if plan.generating}
	<p class="flex items-center gap-2 text-sm text-muted-foreground">
		<LoaderIcon class="size-4 animate-spin" />
		{runs_copy.generating}
	</p>
{/if}
<ol class="grid gap-3">
	{#each plan.steps as step (step.index)}
		{const Icon = $derived(icons[step.state])}
		<li class="flex gap-3">
			<Icon
				class={['mt-0.5 size-4 shrink-0', colours[step.state]]}
				aria-label={runs_copy.step_state[step.state]}
			/>
			<div class="grid min-w-0 gap-0.5">
				<span class="truncate font-mono text-xs font-medium">
					{step.index}. {step.name}
				</span>
				<span class="line-clamp-2 text-xs text-muted-foreground">
					{step.error ?? under?.[step.index - 1] ?? step.instructions}
				</span>
				{#if step.decision}
					<span class="text-xs text-muted-foreground">
						{runs_copy.step_decided(step.decision)}
					</span>
				{/if}
			</div>
		</li>
	{/each}
</ol>
