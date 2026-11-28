<script lang="ts">
	import * as Tooltip from '@werkerai/ui/tooltip';
	import type { Snippet } from 'svelte';

	// Bits supplies the rest of the trigger attributes; only click is composed by callers.
	type TriggerProps = { onclick?: (event: MouseEvent) => void };

	let {
		text,
		child,
		children,
		class: class_name,
	}: {
		text?: string | null;
		child?: Snippet<[TriggerProps]>;
		children?: Snippet;
		class?: string;
	} = $props();
</script>

{#snippet trigger(props: TriggerProps)}
	{#if child}
		{@render child(props)}
	{:else}
		<span {...props} class={class_name}>{@render children?.()}</span>
	{/if}
{/snippet}

{#if text}
	<Tooltip.Root delayDuration={400}>
		<Tooltip.Trigger>
			{#snippet child({
				props: { type: _type, disabled: _disabled, ...props },
			})}
				{@render trigger(props)}
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content
			role="tooltip"
			sideOffset={4}
			class="max-w-[min(28rem,calc(100vw-2rem))] wrap-anywhere"
		>
			{text}
		</Tooltip.Content>
	</Tooltip.Root>
{:else}
	{@render trigger({})}
{/if}
