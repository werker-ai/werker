<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { is_planned, stage_facts } from '#lib/maps/stage-facts.js';
	import type { MapStage, StageCopy } from '#lib/maps/types.js';
	import { maps_copy as copy, runs_copy } from '#lib/messaging.js';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import type { RegistryStatus } from '@werkerai/domain';
	import type { Snippet } from 'svelte';
	import { kind_edge } from './kind-style.js';

	interface Props {
		stage: MapStage;
		text: StageCopy;
		selected: boolean;
		onselect: () => void;
		/** Facts the registry does not hold, such as what a workspace imports. */
		children?: Snippet;
	}

	let { stage, text, selected, onselect, children }: Props = $props();

	const facts = $derived(stage_facts(stage));
	const planned = $derived(is_planned(stage));

	const status_notes: Partial<Record<RegistryStatus, string>> = {
		planned: copy.planned,
	};
</script>

{#snippet chips(heading: string, items: readonly string[])}
	{#if items.length > 0}
		<div>
			<dt class="text-xs font-medium text-muted-foreground">
				{heading}
			</dt>
			<dd class="mt-1 flex flex-wrap gap-1">
				{#each items as item (item)}
					<code class="rounded-sm bg-muted px-1.5 py-0.5 text-xs">
						{item}
					</code>
				{/each}
			</dd>
		</div>
	{/if}
{/snippet}

{#snippet entries(
	heading: string,
	items: readonly {
		id: string;
		summary: string;
		status?: RegistryStatus;
		note?: string;
	}[],
)}
	{#if items.length > 0}
		<div>
			<dt class="text-xs font-medium text-muted-foreground">
				{heading}
			</dt>
			<dd class="mt-1">
				<ul class="grid gap-1.5">
					{#each items as item (item.id)}
						<li class="text-sm">
							<code class="rounded-sm bg-muted px-1.5 py-0.5 text-xs">
								{item.id}
							</code>
							{#if item.status && status_notes[item.status]}
								<Badge variant="outline">
									{status_notes[item.status]}
								</Badge>
							{/if}
							<span class="text-muted-foreground">{item.summary}</span
							>
							{#if item.note}
								<span class="block text-xs text-muted-foreground">
									{item.note}
								</span>
							{/if}
						</li>
					{/each}
				</ul>
			</dd>
		</div>
	{/if}
{/snippet}

<Card.Root
	id={`stage-${stage.id}`}
	class={[
		'scroll-mt-20 gap-3 border-s-4 py-4',
		kind_edge[stage.kind],
		selected && 'ring-2 ring-ring',
	]}
>
	<Card.Header class="px-4">
		<Card.Description
			class="flex flex-wrap items-center gap-2 text-xs"
		>
			{copy.kinds[stage.kind]}
			{#if planned}
				<Badge variant="outline">{copy.planned}</Badge>
			{/if}
		</Card.Description>
		<Card.Title class="text-base">
			<button
				type="button"
				class="rounded-sm text-start hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
				aria-pressed={selected}
				onclick={onselect}
			>
				{text.title}
			</button>
		</Card.Title>
	</Card.Header>
	<Card.Content class="grid gap-3 px-4 text-sm">
		<p>{text.summary}</p>
		<dl class="grid gap-3">
			{@render chips(
				copy.statuses,
				(stage.statuses ?? []).map(
					(status) => runs_copy.status_label[status],
				),
			)}
			{@render entries(
				copy.records,
				facts.things.map((thing) => ({
					...thing,
					note: `${copy.tables}: ${thing.tables.join(', ')}. ${copy.created_by(thing.created_by.join(', '))}.`,
				})),
			)}
			{@render entries(copy.tables, facts.tables)}
			{@render entries(copy.triggers, facts.triggers)}
			{@render entries(copy.abilities, facts.abilities)}
			{@render chips(
				copy.tools,
				facts.tools.map((tool) => tool.id),
			)}
			{@render chips(copy.adapters, facts.adapters)}
			{@render chips(copy.owns, stage.owns ?? [])}
			{@render children?.()}
			{@render chips(copy.sources, stage.sources)}
		</dl>
		{#if stage.route}
			<a
				href={stage.route}
				class="inline-flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline"
			>
				{copy.open_page}
				<ArrowUpRightIcon class="size-3.5" aria-hidden="true" />
				<span class="font-normal text-muted-foreground">
					{stage.route}
				</span>
			</a>
		{/if}
	</Card.Content>
</Card.Root>
