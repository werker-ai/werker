<script lang="ts">
	import {
		map_cell,
		placed_links,
		stage_position,
	} from '#lib/maps/layout.js';
	import { is_planned } from '#lib/maps/stage-facts.js';
	import type {
		MapKind,
		MapLink,
		MapStage,
		StageCopy,
	} from '#lib/maps/types.js';
	import {
		Background,
		Controls,
		MarkerType,
		SvelteFlow,
		type Edge,
		type Node,
		type NodeTypes,
	} from '@xyflow/svelte';
	import '@xyflow/svelte/dist/style.css';
	import { mode } from 'mode-watcher';
	import { set_map } from './context.js';
	import MapNode from './node.svelte';
	import MapRowLabel from './row-label.svelte';

	interface Props {
		/** Names the map for screen readers. */
		label: string;
		stages: readonly MapStage[];
		links: readonly MapLink[];
		copy: Readonly<Record<string, StageCopy>>;
		/** A label per row, top to bottom; none for a map without rows. */
		rows?: readonly string[];
		link_labels?: Readonly<Record<string, string>>;
		/** Curved links, for a map where many share a path. */
		curved?: boolean;
		selected: string | null;
		shown: ReadonlySet<MapKind>;
		onselect: (id: string | null) => void;
	}

	let {
		label,
		stages,
		links,
		copy,
		rows = [],
		link_labels = {},
		curved = false,
		selected,
		shown,
		onselect,
	}: Props = $props();

	set_map({
		get selected() {
			return selected;
		},
		get shown() {
			return shown;
		},
	});

	const node_types: NodeTypes = { stage: MapNode, row: MapRowLabel };

	// A card's position is its left edge, halfway down.
	const origin: [number, number] = [0, 0.5];

	// Svelte Flow measures each node once and writes the size back, so
	// it owns the nodes; what changes later is read from the context.
	// svelte-ignore state_referenced_locally
	let nodes = $state.raw<Node[]>([
		...rows.map((text, index) => ({
			id: `row-${index}`,
			type: 'row',
			position: { x: 0, y: index * map_cell.height },
			origin,
			selectable: false,
			draggable: false,
			data: { label: text },
		})),
		...stages.map((stage) => ({
			id: stage.id,
			type: 'stage',
			position: stage_position(stage),
			origin,
			data: {
				title: copy[stage.id]?.title ?? stage.id,
				summary: copy[stage.id]?.summary ?? '',
				kind: stage.kind,
				planned: is_planned(stage),
			},
		})),
	]);

	// With a stage chosen, its own links stand out and the rest fade.
	function link_style(link: MapLink) {
		const touches = link.from === selected || link.to === selected;

		if (selected && touches)
			return 'stroke: var(--primary); stroke-width: 2; opacity: 1';

		if (selected)
			return 'stroke: var(--muted-foreground); opacity: 0.12';

		return `stroke: var(--muted-foreground); opacity: ${link.implied ? 0.25 : 0.7}`;
	}

	const edges = $derived<Edge[]>(
		placed_links(stages, links).map((link) => ({
			id: `${link.from}>${link.to}`,
			source: link.from,
			target: link.to,
			sourceHandle: `out-${link.sides.out}`,
			targetHandle: `in-${link.sides.in}`,
			type: curved ? 'default' : 'smoothstep',
			label: link.label ? link_labels[link.label] : undefined,
			focusable: false,
			selectable: false,
			deletable: false,
			markerEnd: { type: MarkerType.ArrowClosed },
			zIndex: link.from === selected || link.to === selected ? 1 : 0,
			style: link_style(link),
		})),
	);
</script>

<div
	class="map-canvas h-[60svh] min-h-112 w-full overflow-hidden rounded-xl border bg-muted/30"
	role="figure"
	aria-label={label}
>
	<SvelteFlow
		bind:nodes
		{edges}
		nodeTypes={node_types}
		forceColorMode={mode.current ?? 'light'}
		fitView
		fitViewOptions={{ padding: '2.4%' }}
		minZoom={0.2}
		maxZoom={1.5}
		nodesConnectable={false}
		elementsSelectable={false}
		onnodeclick={({ node }) => {
			if (node.type === 'stage') onselect(node.id);
		}}
		onpaneclick={() => onselect(null)}
	>
		<Background gap={18} size={1} />
		<Controls showLock={false} />
	</SvelteFlow>
</div>

<style>
	/* The canvas takes its colours from the app's theme tokens. */
	.map-canvas :global(.svelte-flow) {
		--xy-background-color: transparent;
		--xy-background-pattern-color: var(--border);
		--xy-controls-button-background-color: var(--card);
		--xy-controls-button-background-color-hover: var(--accent);
		--xy-controls-button-color: var(--foreground);
		--xy-controls-button-border-color: var(--border);
		--xy-edge-label-background-color: var(--card);
		--xy-edge-label-color: var(--muted-foreground);
	}
	.map-canvas :global(.svelte-flow__node-stage) {
		cursor: pointer;
	}
	.map-canvas :global(.svelte-flow__node-row) {
		cursor: default;
	}
</style>
