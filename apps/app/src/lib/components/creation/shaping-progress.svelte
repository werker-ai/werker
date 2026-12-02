<script lang="ts">
	import { shaping_copy } from '#lib/messaging.js';
	import {
		shaping_stages,
		type ShapingStage,
	} from '#lib/creation/shaping.js';
	import type { CreationOutcome } from '@werkerai/domain';
	import type { Snippet } from 'svelte';

	type Props = {
		/** What is being shaped, once creation has said. */
		kind: CreationOutcome | null;
		stage: ShapingStage;
		/** The "just do it now" control, shown beside the stage. */
		action?: Snippet;
	};

	let { kind, stage, action }: Props = $props();

	const current = $derived(shaping_stages[stage - 1]);
</script>

<section class="grid gap-3" aria-label={shaping_copy.label}>
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="grid gap-0.5">
			<p class="text-sm font-medium" data-testid="shaping-kind">
				{shaping_copy.shaping[kind ?? 'unknown']}
			</p>
			<p
				class="text-xs text-muted-foreground"
				data-testid="shaping-step"
			>
				{shaping_copy.step(stage, shaping_stages.length)} · {shaping_copy
					.stages[current]}
			</p>
		</div>
		{@render action?.()}
	</div>
	<ol class="grid grid-cols-4 gap-2">
		{#each shaping_stages as name, index (name)}
			<li
				class="grid gap-1.5"
				aria-current={index + 1 === stage ? 'step' : undefined}
			>
				<span
					class={[
						'h-1 rounded-full',
						index < stage ? 'bg-primary' : 'bg-muted',
					]}
				></span>
				<span
					class={[
						'text-xs',
						index + 1 === stage
							? 'font-medium text-foreground'
							: 'text-muted-foreground',
					]}
				>
					{shaping_copy.stages[name]}
				</span>
			</li>
		{/each}
	</ol>
</section>
