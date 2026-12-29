<script lang="ts">
	import Markdown from '#lib/components/markdown/markdown.svelte';
	import { runs_copy } from '#lib/messaging.js';
	import {
		codemode_parts,
		output_parts,
		type OutputParts,
	} from '#lib/run/output.js';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import CircleDotIcon from '@lucide/svelte/icons/circle-dot';
	import ListChecksIcon from '@lucide/svelte/icons/list-checks';
	import TerminalIcon from '@lucide/svelte/icons/terminal';
	import WrenchIcon from '@lucide/svelte/icons/wrench';
	import type { RunEvent } from '@werkerai/domain';
	import * as Collapsible from '@werkerai/ui/collapsible';
	import RunCode from './run-code.svelte';

	let { event }: { event: RunEvent } = $props();

	const time = $derived(new Date(event.at).toLocaleTimeString());

	// The worker writes a tool call as `tool name(arguments)`.
	const tool_call = $derived(
		event.kind === 'pi.assistant'
			? /^tool (\w+)\(([\s\S]*)\)$/.exec(event.text)
			: null,
	);

	// Codemode's arguments carry its script; other tools show as output.
	const tool_parts = $derived(
		tool_call
			? (codemode_parts(tool_call[2], runs_copy.cut_short) ??
					output_parts(tool_call[2]))
			: output_parts(''),
	);

	// What the worker says the event is about; its text is not parsed.
	const step_output = $derived(
		event.data?.type === 'step_output'
			? { name: event.data.name, text: event.data.summary }
			: null,
	);

	const planned_count = $derived(
		event.data?.type === 'generated' ? event.data.steps.length : 0,
	);
</script>

{#snippet marker(icon: typeof CircleDotIcon, text: string)}
	{const Icon = $derived(icon)}
	<!-- Padded like an expandable row, so the times line up. -->
	<div
		class="flex items-start gap-2 border-x border-transparent px-3 text-xs text-muted-foreground"
	>
		<time class="shrink-0 tabular-nums opacity-70">{time}</time>
		<Icon class="mt-px size-3.5 shrink-0" />
		<span class="min-w-0 flex-1 wrap-anywhere">{text}</span>
	</div>
{/snippet}

{#snippet expandable(
	icon: typeof CircleDotIcon,
	title: string,
	parts: OutputParts,
)}
	{const Icon = $derived(icon)}
	<Collapsible.Root class="group/event rounded-lg border bg-muted/30">
		<Collapsible.Trigger
			class="flex w-full items-center gap-2 px-3 py-2 text-start text-xs text-muted-foreground hover:text-foreground"
		>
			<time class="shrink-0 tabular-nums opacity-70">{time}</time>
			<Icon class="size-3.5 shrink-0" />
			<span class="min-w-0 flex-1 truncate font-medium">{title}</span>
			<ChevronRightIcon
				class="size-3.5 shrink-0 transition-transform group-data-[state=open]/event:rotate-90"
			/>
		</Collapsible.Trigger>
		<Collapsible.Content class="border-t">
			{#if parts.lead}
				<p class="px-3 pt-2 text-xs text-muted-foreground">
					{parts.lead}
				</p>
			{/if}
			<RunCode code={parts.code} language={parts.language} />
		</Collapsible.Content>
	</Collapsible.Root>
{/snippet}

{#if event.kind === 'pi.user'}
	<div
		class="ms-auto max-w-[85%] rounded-xl bg-muted px-4 py-3 text-sm whitespace-pre-wrap"
	>
		{event.text}
	</div>
{:else if tool_call}
	{@render expandable(
		WrenchIcon,
		runs_copy.tool(tool_call[1]),
		tool_parts,
	)}
{:else if event.kind === 'pi.assistant'}
	<!-- An agent writes markdown. Runs before 2026-11-28 stored it on
	     one line, so their lists and code blocks show run together. -->
	<Markdown text={event.text} />
{:else if event.kind === 'pi.tool-result'}
	{@render expandable(
		TerminalIcon,
		runs_copy.tool_result,
		output_parts(event.text),
	)}
{:else if step_output}
	{@render expandable(
		TerminalIcon,
		runs_copy.output_of(step_output.name),
		output_parts(step_output.text),
	)}
{:else if event.kind === 'generated'}
	{@render expandable(
		ListChecksIcon,
		runs_copy.planned(planned_count),
		{ lead: '', code: event.text, language: 'markdown' },
	)}
{:else}
	{@render marker(CircleDotIcon, event.text)}
{/if}
