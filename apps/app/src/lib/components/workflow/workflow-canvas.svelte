<script lang="ts">
	import {
		add_node_id,
		canvas_layout,
		cell,
		columns_for,
		nearest_step,
		type CanvasStep,
	} from '#lib/workflow/canvas.js';
	import type { Edge, Node } from '@xyflow/svelte';
	import { untrack } from 'svelte';
	import { set_canvas } from './canvas-context.js';
	import FlowView from './flow-view.svelte';

	type Props = {
		/** Names the canvas for screen readers. */
		title: string;
		steps: readonly CanvasStep[];
		/** Shows the add node and lets steps be selected. */
		editable?: boolean;
		selected?: string | null;
		onselect?: (key: string | null) => void;
		onadd?: () => void;
		/** A step dragged to another step's place, by index. */
		onmove?: (from: number, to: number) => void;
		/** On large screens, fill the parent's height instead of sizing to the rows. */
		fill?: boolean;
	};

	let {
		title,
		steps,
		editable = false,
		selected = null,
		onselect,
		onadd,
		onmove,
		fill = false,
	}: Props = $props();

	let width = $state(0);

	// As many nodes per row as fit at full size; one per row on phones.
	const columns = $derived(width > 0 ? columns_for(width) : 4);

	const layout = $derived(
		canvas_layout(steps, { columns, editable }),
	);

	const height = $derived(layout.rows * cell.height + 80);

	// Refit when the shape changes: a step added, removed or moved, or
	// the rows rewrapping.
	// Bumped to put a dropped card back in its place.
	let snap = $state(0);

	const shape = $derived(
		`${snap}:${columns}:${layout.nodes.map((node) => node.id).join(',')}`,
	);

	// The cards read live values from here: Svelte Flow copies node
	// data, so values put there would not update.
	set_canvas({
		get steps() {
			return steps;
		},
		get selected() {
			return selected;
		},
		add: () => onadd?.(),
	});

	// xyflow hides a node until it has measured it, and measures only
	// new node objects when their size changes. So nodes are rebuilt
	// only when the shape changes, and carry no live values.
	const nodes = $derived.by<Node[]>(() => {
		void shape;

		return untrack(() =>
			layout.nodes.map((node) => ({
				id: node.id,
				type: node.kind,
				position: { x: node.x, y: node.y },
				draggable: node.kind === 'step',
				data: { index: node.index },
			})),
		);
	});

	const edges = $derived<Edge[]>(
		layout.edges.map((edge) => ({
			id: edge.id,
			source: edge.source,
			target: edge.target,
			sourceHandle: `out-${edge.from}`,
			targetHandle: `in-${edge.to}`,
			// The flow is read from the cards; edges are not separate controls.
			focusable: false,
			selectable: false,
			deletable: false,
			animated: edge.active,
			style:
				edge.target === add_node_id
					? 'stroke-dasharray: 4 4; stroke: var(--muted-foreground); opacity: 0.5'
					: 'stroke: var(--muted-foreground); opacity: 0.6',
		})),
	);
</script>

<div
	class:editable
	class="workflow-canvas relative h-(--canvas-height) w-full overflow-hidden rounded-xl border bg-muted/30 {fill
		? 'lg:h-full'
		: ''}"
	style:--canvas-height={`${height}px`}
	role="figure"
	aria-label={title}
	bind:clientWidth={width}
>
	<!-- Drawn once the width is known, so it lays out and fits once. -->
	{#if width > 0}
		{#key shape}
			<FlowView
				initial_nodes={nodes}
				{edges}
				onnodeclick={(node) => {
					if (editable && node.type === 'step') onselect?.(node.id);
				}}
				onpaneclick={() => onselect?.(null)}
				ondrop={(node) => {
					// Outside the builder a card can be moved, but nothing changes.
					if (!editable) return;
					const from = layout.nodes.find(
						(n) => n.id === node.id,
					)?.index;
					const to = nearest_step(layout, node.position);
					if (from === undefined || to === null) return;
					if (to !== from) onmove?.(from, to);
					else snap++;
				}}
			/>
		{/key}
	{/if}
</div>

<style>
	/* The canvas takes its colours from the app's theme tokens. */
	.workflow-canvas :global(.svelte-flow) {
		--xy-background-color: transparent;
		--xy-background-pattern-color: var(--border);
		--xy-controls-button-background-color: var(--card);
		--xy-controls-button-background-color-hover: var(--accent);
		--xy-controls-button-color: var(--foreground);
		--xy-controls-button-border-color: var(--border);
	}
	.workflow-canvas :global(.svelte-flow__node) {
		cursor: default;
	}
	.workflow-canvas :global(.svelte-flow__node-step) {
		cursor: grab;
	}
	.workflow-canvas :global(.svelte-flow__node-step.dragging) {
		cursor: grabbing;
	}
</style>
