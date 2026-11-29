<script lang="ts">
	import { workflows_copy } from '#lib/messaging.js';
	import type { StepState } from '#lib/run/steps.js';
	import { agent_tone } from '#lib/workflow-canvas.js';
	import BotIcon from '@lucide/svelte/icons/bot';
	import CheckIcon from '@lucide/svelte/icons/check';
	import LoaderIcon from '@lucide/svelte/icons/loader-circle';
	import MessageCircleQuestionIcon from '@lucide/svelte/icons/message-circle-question-mark';
	import SkipForwardIcon from '@lucide/svelte/icons/skip-forward';
	import XIcon from '@lucide/svelte/icons/x';
	import { get_canvas } from './canvas-context.js';
	import NodeHandles from './node-handles.svelte';

	let { id, data }: { id: string; data: { index: number } } =
		$props();

	const canvas = get_canvas();
	const step = $derived(canvas.steps[data.index]);
	const name = $derived(step?.name ?? '');
	const agent_name = $derived(step?.agent_name ?? null);
	const instructions = $derived(step?.instructions ?? '');
	const state = $derived<StepState | undefined>(step?.state);
	const selected = $derived(canvas.selected === id);

	const state_borders: Partial<Record<StepState, string>> = {
		done: 'border-success',
		running: 'border-info',
		failed: 'border-destructive',
		needs_input: 'border-warning',
	};

	const badge_colours: Partial<Record<StepState, string>> = {
		done: 'bg-success text-success-foreground',
		cancelled: 'bg-muted-foreground text-background',
		skipped: 'bg-muted-foreground text-background',
		running: 'bg-info text-info-foreground',
		needs_input: 'bg-warning text-warning-foreground',
	};

	const border = $derived.by(() => {
		const by_state = state && state_borders[state];

		if (by_state) return by_state;

		return selected ? 'border-primary' : 'border-border';
	});

	const badge = $derived(
		(state && badge_colours[state]) ??
			'bg-destructive text-destructive-foreground',
	);
</script>

<div
	class="relative w-64 rounded-xl border-2 bg-card text-card-foreground shadow-sm transition-colors {border}"
>
	{#if state && state !== 'pending'}
		<span
			class="absolute -top-2.5 -right-2.5 flex size-5 items-center justify-center rounded-full {badge}"
		>
			{#if state === 'done'}
				<CheckIcon class="size-3" strokeWidth={3} />
			{:else if state === 'running'}
				<LoaderIcon class="size-3 animate-spin" strokeWidth={3} />
			{:else if state === 'needs_input'}
				<MessageCircleQuestionIcon class="size-3" strokeWidth={3} />
			{:else if state === 'skipped'}
				<SkipForwardIcon class="size-3" strokeWidth={3} />
			{:else}
				<XIcon class="size-3" strokeWidth={3} />
			{/if}
			<span class="sr-only">{workflows_copy.state[state]}</span>
		</span>
	{/if}
	<div class="flex items-center gap-3 p-3">
		<span
			class="flex size-9 shrink-0 items-center justify-center rounded-lg {agent_tone(
				agent_name,
			)}"
		>
			<BotIcon class="size-4.5" />
		</span>
		<div class="grid min-w-0">
			<span class="truncate text-sm font-medium">{name}</span>
			<span class="truncate text-xs text-muted-foreground">
				{agent_name ?? workflows_copy.no_agent}
			</span>
		</div>
	</div>
	<div
		class="flex items-center justify-between gap-2 rounded-b-[10px] border-t bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground"
	>
		<span class="shrink-0 whitespace-nowrap"
			>{workflows_copy.step_number(data.index + 1)}</span
		>
		{#if instructions}
			<span class="truncate">{instructions}</span>
		{/if}
	</div>
	<NodeHandles />
</div>
