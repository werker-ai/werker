<script lang="ts">
	import RunCode from '#lib/components/run/run-code.svelte';
	import { runs_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import {
		instruction_parts,
		long_request,
	} from '#lib/run/output.js';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import * as Collapsible from '@werkerai/ui/collapsible';

	/**
	 * What the run was asked to do. A short request is shown as written;
	 * a long prompt, or one that carries JSON, is folded to its first
	 * line and opens to prose with the JSON highlighted.
	 */
	let { text }: { text: string } = $props();

	const parts = $derived(instruction_parts(text));

	const long = $derived(
		long_request(text) || parts.some((part) => part.kind === 'json'),
	);

	const first_line = $derived(text.trim().split('\n', 1)[0]);
</script>

{#if !long}
	<p class="text-sm whitespace-pre-wrap text-muted-foreground">
		{text}
	</p>
{:else}
	<Collapsible.Root
		class="group/instructions min-w-0 rounded-lg border bg-muted/30"
	>
		<Collapsible.Trigger
			class="flex w-full items-center gap-2 px-3 py-2 text-start text-xs text-muted-foreground hover:text-foreground"
		>
			<span class="shrink-0 font-medium">
				{runs_copy.instructions}
			</span>
			<span
				class="min-w-0 flex-1 truncate group-data-[state=open]/instructions:invisible"
			>
				{first_line}
			</span>
			<ChevronRightIcon
				class="size-3.5 shrink-0 transition-transform group-data-[state=open]/instructions:rotate-90"
			/>
		</Collapsible.Trigger>
		<Collapsible.Content forceMount>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						class="grid grid-cols-1 border-t"
						transition:slide_open
					>
						{#each parts as part, index (index)}
							{#if part.kind === 'json'}
								<div
									class="border-y bg-background/50 first:border-t-0"
								>
									<RunCode code={part.code} language="json" />
								</div>
							{:else}
								<p
									class="px-3 py-2 text-sm leading-relaxed wrap-break-word whitespace-pre-wrap text-muted-foreground"
								>
									{part.text}
								</p>
							{/if}
						{/each}
					</div>
				{/if}
			{/snippet}
		</Collapsible.Content>
	</Collapsible.Root>
{/if}
