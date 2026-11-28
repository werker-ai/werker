<!-- One of the five metrics per piece of work, with how it moved from the period before. -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import ArrowDownRightIcon from '@lucide/svelte/icons/arrow-down-right';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import * as Card from '@werkerai/ui/card';
	import { cn } from '@werkerai/ui/utils';

	let {
		label,
		title,
		value,
		detail,
		change = null,
	}: {
		label: string;
		/** What the metric counts, for the label's tooltip. */
		title: string;
		value: string;
		detail?: string;
		/**
		 * How it moved: the text to show, which way it went, whether
		 * that is good, and what it is against.
		 */
		change?: {
			text: string;
			up: boolean;
			tone: 'good' | 'bad' | 'neutral';
			title: string;
		} | null;
	} = $props();
</script>

<Card.Root class="gap-1 py-4">
	<Card.Header class="px-4">
		<Card.Description class="text-xs">
			<Hint text={title}>{label}</Hint>
		</Card.Description>
	</Card.Header>
	<Card.Content class="px-4">
		<p class="flex items-baseline gap-2">
			<span
				class="text-2xl font-semibold tracking-tight tabular-nums"
			>
				{value}
			</span>
			{#if change}
				<Hint
					text={change.title}
					class={cn(
						'inline-flex items-center gap-0.5 text-xs font-medium tabular-nums',
						change.tone === 'good' && 'text-success',
						change.tone === 'bad' && 'text-destructive',
						change.tone === 'neutral' && 'text-muted-foreground',
					)}
				>
					{#if change.up}
						<ArrowUpRightIcon class="size-3" aria-hidden="true" />
					{:else}
						<ArrowDownRightIcon class="size-3" aria-hidden="true" />
					{/if}
					{change.text}
				</Hint>
			{/if}
		</p>
		{#if detail}
			<p class="mt-0.5 truncate text-xs text-muted-foreground">
				{detail}
			</p>
		{/if}
	</Card.Content>
</Card.Root>
