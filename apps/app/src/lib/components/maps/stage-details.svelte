<script lang="ts">
	import { doc_url } from '#lib/docs-site.js';
	import { stage_facts } from '#lib/maps/stage-facts.js';
	import type { MapStage, StageCopy } from '#lib/maps/types.js';
	import { maps_copy as copy, runs_copy } from '#lib/messaging.js';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import type { RegistryStatus } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import type { Snippet } from 'svelte';

	interface Props {
		stage: MapStage;
		text: StageCopy;
		/** Facts the registry does not hold, such as what a package imports. */
		children?: Snippet;
	}

	let { stage, text, children }: Props = $props();

	const facts = $derived(stage_facts(stage));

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
							<span class="text-muted-foreground">
								{item.summary}
							</span>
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

<div class="grid gap-4 text-sm">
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
		{#if stage.sources.length > 0}
			<div>
				<dt class="text-xs font-medium text-muted-foreground">
					{copy.sources}
				</dt>
				<dd class="mt-1 flex flex-wrap gap-1">
					{#each stage.sources as source (source)}
						{const href = $derived(doc_url(source))}
						{#if href}
							<a
								{href}
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs hover:underline"
							>
								{source.split('/').at(-1)}
								<ArrowUpRightIcon class="size-3" aria-hidden="true" />
							</a>
						{:else}
							<code class="rounded-sm bg-muted px-1.5 py-0.5 text-xs">
								{source}
							</code>
						{/if}
					{/each}
				</dd>
			</div>
		{/if}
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
</div>
