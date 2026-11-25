<script lang="ts">
	import type {
		MapKind,
		MapLink,
		MapStage,
		StageCopy,
	} from '#lib/maps/types.js';
	import type { Snippet } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import MapCanvas from './canvas.svelte';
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

	// A map with rows lists its cards under each row's name.
	const groups = $derived(
		rows.length > 0
			? rows.map((name, row) => ({
					name,
					stages: stages.filter((stage) => stage.row === row),
				}))
			: [{ name: '', stages }],
	);

	function choose(id: string | null, reveal: boolean) {
		selected = id === selected ? null : id;

		if (selected && reveal)
			document
				.getElementById(`stage-${selected}`)
				?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	}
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
		onselect={(id) => choose(id, true)}
	/>
	<h2 class="pt-2 text-lg font-semibold tracking-tight">{heading}</h2>
	{#each groups as group (group.name)}
		{#if group.name}
			<h3 class="text-sm font-medium text-muted-foreground">
				{group.name}
			</h3>
		{/if}
		<div
			class="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3"
		>
			{#each group.stages as stage (stage.id)}
				<StageDetails
					{stage}
					text={copy[stage.id] ?? { title: stage.id, summary: '' }}
					selected={selected === stage.id}
					onselect={() => choose(stage.id, false)}
				>
					{@render extra?.(stage)}
				</StageDetails>
			{/each}
		</div>
	{/each}
</section>
