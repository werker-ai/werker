<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { is_planned } from '#lib/maps/stage-facts.js';
	import type {
		MapKind,
		MapLink,
		MapStage,
		StageCopy,
	} from '#lib/maps/types.js';
	import { maps_copy } from '#lib/messaging.js';
	import XIcon from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import MapCanvas from './canvas.svelte';
	import { kind_dot } from './kind-style.js';
	import MapLegend from './legend.svelte';
	import StageDetails from './stage-details.svelte';

	interface Props {
		label: string;
		intro: string;
		/** Heading over the cards that say each stage in full. */
		heading: string;
		stages: readonly MapStage[];
		links: readonly MapLink[];
		copy: Readonly<Record<string, StageCopy>>;
		rows?: readonly string[];
		link_labels?: Readonly<Record<string, string>>;
		curved?: boolean;
		/** More facts for one stage's card. */
		extra?: Snippet<[MapStage]>;
	}

	let {
		label,
		intro,
		heading,
		stages,
		links,
		copy,
		rows = [],
		link_labels,
		curved = false,
		extra,
	}: Props = $props();

	const kinds = $derived([
		...new Set(stages.map((stage) => stage.kind)),
	]);

	// svelte-ignore state_referenced_locally
	const shown = new SvelteSet<MapKind>(kinds);
	let selected = $state<string | null>(null);

	const open_stage = $derived(
		stages.find((stage) => stage.id === selected) ?? null,
	);

	const text_of = (stage: MapStage) =>
		copy[stage.id] ?? { title: stage.id, summary: '' };

	// A map with rows lists its stages under each row's name.
	const groups = $derived(
		rows.length > 0
			? rows.map((name, row) => ({
					name,
					stages: stages.filter((stage) => stage.row === row),
				}))
			: [{ name: '', stages }],
	);
</script>

<section class="grid gap-4" aria-label={label}>
	<div class="flex flex-wrap items-end justify-between gap-3">
		<p class="max-w-3xl text-sm text-muted-foreground">{intro}</p>
		<MapLegend
			{kinds}
			{shown}
			ontoggle={(kind, on) => {
				if (on) shown.add(kind);
				else shown.delete(kind);
			}}
		/>
	</div>
	<!-- The panel is always there on a wide screen, so opening a stage
	     does not change the canvas's width under the map. -->
	<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
		<MapCanvas
			{label}
			{stages}
			{links}
			{copy}
			{rows}
			{link_labels}
			{curved}
			{selected}
			{shown}
			onselect={(id) => (selected = id)}
		/>
		<aside
			class={[
				'min-h-0 flex-col overflow-hidden rounded-xl border bg-card lg:flex lg:h-[60svh] lg:min-h-112',
				open_stage ? 'flex' : 'hidden',
			]}
			aria-label={maps_copy.details}
		>
			{#if open_stage}
				<header class="flex items-start gap-2 border-b p-4">
					<div class="grid min-w-0 flex-1 gap-1">
						<p
							class="flex items-center gap-2 text-xs text-muted-foreground"
						>
							<span
								class={[
									'size-2 rounded-full',
									kind_dot[open_stage.kind],
								]}
								aria-hidden="true"
							></span>
							{maps_copy.kinds[open_stage.kind]}
							{#if is_planned(open_stage)}
								<Badge variant="outline">{maps_copy.planned}</Badge>
							{/if}
						</p>
						<h2 class="leading-snug font-semibold">
							{text_of(open_stage).title}
						</h2>
					</div>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={maps_copy.close_details}
						onclick={() => (selected = null)}
					>
						<XIcon />
					</Button>
				</header>
				<div class="min-h-0 flex-1 overflow-y-auto p-4">
					<StageDetails stage={open_stage} text={text_of(open_stage)}>
						{@render extra?.(open_stage)}
					</StageDetails>
				</div>
			{:else}
				<p
					class="m-auto max-w-56 p-4 text-center text-sm text-muted-foreground"
				>
					{maps_copy.details_empty}
				</p>
			{/if}
		</aside>
	</div>
	<!-- The same stages as text: reachable without the canvas, and
	     found by a search of the page. -->
	<div class="grid gap-3">
		<h2 class="text-sm font-medium">{heading}</h2>
		{#each groups as group (group.name)}
			<div class="flex flex-wrap items-center gap-1.5">
				{#if group.name}
					<h3 class="w-28 shrink-0 text-xs text-muted-foreground">
						{group.name}
					</h3>
				{/if}
				{#each group.stages as stage (stage.id)}
					<Button
						variant="outline"
						size="sm"
						class="h-7 gap-1.5 px-2 text-xs font-normal"
						aria-pressed={selected === stage.id}
						onclick={() => (selected = stage.id)}
					>
						<span
							class={['size-2 rounded-full', kind_dot[stage.kind]]}
							aria-hidden="true"
						></span>
						{text_of(stage).title}
					</Button>
				{/each}
			</div>
		{/each}
	</div>
</section>
