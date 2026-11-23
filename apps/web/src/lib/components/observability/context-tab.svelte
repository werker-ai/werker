<!-- Ported from my-pi's pi-observability (views/session/context-tab.svelte). Werker does not store the system prompt or a working directory, so those are left out. -->
<script lang="ts">
	import CopyButton from '#lib/components/copy-button.svelte';
	import CodeView from '#lib/components/observability/code-view.svelte';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import { observability_copy as copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import type { RunDetail } from '@werkerai/domain';

	let { run, prompt }: { run: RunDetail; prompt: string | null } =
		$props();

	const facts = $derived(
		[
			[copy.run_id, run.id],
			[copy.workflow, run.workflow_name],
			[copy.agent, run.agent_name],
			[copy.model, run.model_id],
		].filter((fact): fact is [string, string] => Boolean(fact[1])),
	);
</script>

<div class="grid gap-6 px-4 pb-4">
	<dl
		class="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]"
	>
		{#each facts as [label, value] (label)}
			<dt class="text-muted-foreground">{label}</dt>
			<dd class="flex min-w-0 items-start gap-1">
				<span class="font-mono text-xs leading-6 break-all"
					>{value}</span
				>
				<CopyButton {value} label={copy.copy_fact(label)} />
			</dd>
		{/each}
	</dl>

	{#if prompt}
		<Collapsible.Root class="rounded-lg border">
			<Collapsible.Trigger
				class="group flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium"
			>
				<ChevronRightIcon
					class="size-4 transition-transform group-data-[state=open]:rotate-90"
				/>
				{copy.first_prompt}
				<span
					class="ml-auto text-xs font-normal text-muted-foreground"
					>{copy.characters(prompt.length)}</span
				>
			</Collapsible.Trigger>
			<Collapsible.Content forceMount>
				{#snippet child({ props, open })}
					{#if open}
						<div {...props} transition:slide_open>
							<CodeView
								code={prompt}
								language="markdown"
								class="max-h-128 rounded-none border-x-0 border-b-0"
							/>
						</div>
					{/if}
				{/snippet}
			</Collapsible.Content>
		</Collapsible.Root>
	{/if}
</div>
