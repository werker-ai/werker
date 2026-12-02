<script lang="ts">
	import PickedChips from '#lib/components/composer/picked-chips.svelte';
	import { picked_chips } from '#lib/mentions/new-picks.js';
	import { creation_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import { fold_request } from '#lib/run/output.js';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import type { RunPicks } from '@werkerai/domain';
	import * as Collapsible from '@werkerai/ui/collapsible';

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

	// A long request shows its start, so it does not fill the column.
	const folded = $derived(fold_request(instructions));
	let open = $state(false);

	const head = $derived(
		folded.rest && !open ? `${folded.head}…` : folded.head,
	);
</script>

<section class="grid gap-2" aria-labelledby="creation-request">
	<h2
		id="creation-request"
		class="text-xs font-medium text-muted-foreground"
	>
		{creation_copy.request}
	</h2>
	<Collapsible.Root
		bind:open
		class="creation-request group/request rounded-xl border bg-card px-4 py-3 text-sm wrap-anywhere"
	>
		<p class="whitespace-pre-wrap">{head}</p>
		{#if folded.rest}
			<Collapsible.Content forceMount>
				{#snippet child({ props, open: shown })}
					{#if shown}
						<p
							{...props}
							class="whitespace-pre-wrap"
							transition:slide_open
						>
							{folded.rest}
						</p>
					{/if}
				{/snippet}
			</Collapsible.Content>
			<Collapsible.Trigger
				class="mt-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
			>
				{open
					? creation_copy.request_less
					: creation_copy.request_more}
				<ChevronDownIcon
					class="size-3.5 transition-transform group-data-[state=open]/request:rotate-180"
				/>
			</Collapsible.Trigger>
		{/if}
	</Collapsible.Root>
	<PickedChips {chips} />
</section>
