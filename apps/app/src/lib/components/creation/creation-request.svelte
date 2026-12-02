<script lang="ts">
	import PickedChips from '#lib/components/composer/picked-chips.svelte';
	import { creation_copy } from '#lib/messaging.js';
	import { picked_chips } from '#lib/mentions/new-picks.js';
	import type { RunPicks } from '@werkerai/domain';

	let {
		instructions,
		picks,
	}: {
		/** What the person asked for, as they wrote it. */
		instructions: string;
		/** What they picked from the @ and / menus, if anything. */
		picks: RunPicks | null | undefined;
	} = $props();

	const chips = $derived(picks ? picked_chips(picks) : []);
</script>

<section class="grid gap-2" aria-labelledby="creation-request">
	<h2
		id="creation-request"
		class="text-xs font-medium text-muted-foreground"
	>
		{creation_copy.request}
	</h2>
	<p
		class="creation-request rounded-xl border bg-card px-4 py-3 text-sm wrap-anywhere whitespace-pre-wrap"
	>
		{instructions}
	</p>
	<PickedChips {chips} />
</section>
