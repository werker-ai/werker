import type { StepState } from './run-steps.ts';

/** One step as the canvas shows it. */
export type CanvasStep = {
	/** Stable while editing, so nodes keep their identity. */
	readonly key: string;
	readonly name: string;
	readonly agent_name: string | null;
	readonly instructions: string;
	/** How far a run got with this step; absent outside a run. */
	readonly state?: StepState;
};

/** Where an edge leaves or enters a node. */
export type CanvasSide = 'left' | 'right' | 'top' | 'bottom';

export type CanvasLayout = {
	readonly nodes: readonly {
		readonly id: string;
		readonly kind: 'start' | 'step' | 'add';
		readonly x: number;
		readonly y: number;
		readonly index: number;
	}[];
	readonly edges: readonly {
		readonly id: string;
		readonly source: string;
		readonly target: string;
		readonly from: CanvasSide;
		readonly to: CanvasSide;
		/** The target step is running, so the edge animates. */
		readonly active: boolean;
	}[];
	readonly rows: number;
};

export const start_node_id = 'start';
export const add_node_id = 'add';

function node_kind(id: string) {
	if (id === start_node_id) return 'start' as const;
	if (id === add_node_id) return 'add' as const;
	return 'step' as const;
}

/** Room per node: the card plus the gap to the next. */
export const cell = { width: 320, height: 170 } as const;

/** How many nodes fit side by side in a canvas this wide. */
export function columns_for(width: number) {
	return Math.max(1, Math.floor((width - 48) / cell.width));
}

/**
 * Places a start node, the steps in order and, when editing, an add
 * node after the last step. Nodes run in rows of `columns` that turn
 * back at each end (left to right, then right to left), so a long
 * workflow wraps instead of shrinking; one column is a plain list.
 */
export function canvas_layout(
	steps: readonly CanvasStep[],
	options: { columns: number; editable: boolean },
): CanvasLayout {
	const columns = Math.max(1, options.columns);
	const ids = [
		start_node_id,
		...steps.map((step) => step.key),
		...(options.editable ? [add_node_id] : []),
	];
	const place = (position: number) => {
		const row = Math.floor(position / columns);
		const along = position % columns;
		const column = row % 2 === 0 ? along : columns - 1 - along;
		return { row, column };
	};
	const nodes = ids.map((id, position) => {
		const { row, column } = place(position);
		return {
			id,
			kind: node_kind(id),
			x: column * cell.width,
			y: row * cell.height,
			index: position - 1,
		};
	});
	const edges = ids.slice(1).map((target, offset) => {
		const source = ids[offset]!;
		const from = place(offset);
		const to = place(offset + 1);
		const step = steps.find((candidate) => candidate.key === target);
		let sides: [CanvasSide, CanvasSide] = ['left', 'right'];
		if (from.row !== to.row) sides = ['bottom', 'top'];
		else if (to.column > from.column) sides = ['right', 'left'];
		return {
			id: `${source}->${target}`,
			source,
			target,
			from: sides[0],
			to: sides[1],
			active: step?.state === 'running',
		};
	});
	return {
		nodes,
		edges,
		rows: Math.ceil(ids.length / columns),
	};
}

const tones = [
	'bg-violet-500/15 text-violet-600 dark:text-violet-300',
	'bg-sky-500/15 text-sky-600 dark:text-sky-300',
	'bg-amber-500/15 text-amber-700 dark:text-amber-300',
	'bg-rose-500/15 text-rose-600 dark:text-rose-300',
	'bg-teal-500/15 text-teal-700 dark:text-teal-300',
] as const;

/** A colour for an agent's tile, the same for the same name. */
export function agent_tone(name: string | null) {
	if (!name) return 'bg-muted text-muted-foreground';
	let hash = 0;
	for (const char of name.toLowerCase())
		hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return tones[hash % tones.length]!;
}

/**
 * The step slot nearest a point, as a step index: where a step dropped
 * there should move to. Null when the layout has no steps.
 */
export function nearest_step(
	layout: CanvasLayout,
	point: { x: number; y: number },
) {
	let best: { index: number; distance: number } | null = null;
	for (const node of layout.nodes) {
		if (node.kind !== 'step') continue;
		const distance = Math.hypot(node.x - point.x, node.y - point.y);
		if (!best || distance < best.distance)
			best = { index: node.index, distance };
	}
	return best?.index ?? null;
}
