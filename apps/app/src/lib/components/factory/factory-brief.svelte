<!-- A factory's brief, folded: what done means and what was assumed, and the rest of what it works on. -->
<script lang="ts">
	import { factory_page_copy as copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import type { WorkBrief } from '@werkerai/domain';
	import * as Collapsible from '@werkerai/ui/collapsible';

	let {
		brief,
		more = '',
		open = $bindable(false),
	}: {
		brief: WorkBrief | null;
		/** The description past its first paragraph. */
		more?: string;
		open?: boolean;
	} = $props();

	const lists = $derived(
		[
			{ title: copy.done, items: brief?.done ?? [] },
			{ title: copy.assumed, items: brief?.assumed ?? [] },
		].filter((list) => list.items.length),
	);
</script>

{#if lists.length || more}
	<Collapsible.Root bind:open class="rounded-xl border bg-card">
		<Collapsible.Trigger
			class="flex w-full items-center gap-1.5 rounded-xl px-3 py-2 text-start text-sm font-medium focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
		>
			<ChevronRightIcon
				class={[
					'size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
					open && 'rotate-90',
				]}
			/>
			{copy.brief}
			<span
				class="hidden font-normal text-muted-foreground sm:inline"
			>
				· {copy.brief_hint}
			</span>
		</Collapsible.Trigger>
		<Collapsible.Content forceMount>
			{#snippet child({ props, open: shown })}
				{#if shown}
					<div {...props} transition:slide_open>
						<div
							class="grid gap-4 px-4 pt-1 pb-4 text-sm sm:grid-cols-2"
						>
							{#each lists as list (list.title)}
								<div class="grid content-start gap-1">
									<h3
										class="text-xs font-semibold text-muted-foreground"
									>
										{list.title}
									</h3>
									<ul class="grid list-disc gap-1 ps-4">
										{#each list.items as item, index (index)}
											<li>{item}</li>
										{/each}
									</ul>
								</div>
							{/each}
							{#if more}
								<div class="grid content-start gap-1 sm:col-span-2">
									<h3
										class="text-xs font-semibold text-muted-foreground"
									>
										{copy.works_on}
									</h3>
									<p
										class="wrap-anywhere whitespace-pre-line text-muted-foreground"
									>
										{more}
									</p>
								</div>
							{/if}
						</div>
					</div>
				{/if}
			{/snippet}
		</Collapsible.Content>
	</Collapsible.Root>
{/if}
