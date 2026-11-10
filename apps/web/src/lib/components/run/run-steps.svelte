<script lang="ts">
	import { runs_copy } from '#lib/messaging.js';
	import type { RunPlan, StepState } from '#lib/run-steps.js';
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import CircleDashedIcon from '@lucide/svelte/icons/circle-dashed';
	import CircleXIcon from '@lucide/svelte/icons/circle-x';
	import LoaderIcon from '@lucide/svelte/icons/loader';
	import MessageCircleQuestionMarkIcon from '@lucide/svelte/icons/message-circle-question-mark';

	let { plan }: { plan: RunPlan } = $props();

	const icons: Record<StepState, typeof CircleCheckIcon> = {
		pending: CircleDashedIcon,
		running: LoaderIcon,
		done: CircleCheckIcon,
		failed: CircleXIcon,
		needs_input: MessageCircleQuestionMarkIcon,
		cancelled: CircleDashedIcon,
	};
	const colours: Record<StepState, string> = {
		pending: 'text-muted-foreground',
		running: 'animate-spin text-foreground',
		done: 'text-emerald-600 dark:text-emerald-400',
		failed: 'text-destructive',
		needs_input: 'text-amber-600 dark:text-amber-400',
		cancelled: 'text-muted-foreground',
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
		{@const Icon = icons[step.state]}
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
					{step.error ?? step.instructions}
				</span>
			</div>
		</li>
	{/each}
</ol>
