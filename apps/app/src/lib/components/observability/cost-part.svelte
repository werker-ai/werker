<!-- Werker: one part of a cost, as money, or as time or calls when it has no price. -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { observability_copy as copy } from '#lib/messaging.js';
	import { money } from '#lib/observability-format.js';

	let {
		cost,
		amount,
	}: {
		cost: number | null;
		/** Sandbox seconds or calls, shown with or instead of a price. */
		amount: string | null;
	} = $props();
</script>

{#if cost === null}
	<Hint class="text-muted-foreground" text={copy.no_price}>
		{amount} · {copy.no_price}
	</Hint>
{:else}
	{money(cost)}
	{#if amount}
		<span class="text-xs text-muted-foreground">· {amount}</span>
	{/if}
{/if}
