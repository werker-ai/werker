import { expect, test } from 'vitest';
import {
	add_node_id,
	agent_tone,
	canvas_layout,
	columns_for,
	nearest_step,
	start_node_id,
} from './workflow-canvas.ts';

const step = (key: string, state?: 'running') => {
	const base = {
		key,
		name: key,
		agent_name: 'Writer',
		instructions: '',
	};

	return state ? { ...base, state } : base;
};

test('puts start, steps and the add node in one row when they fit', () => {
	const layout = canvas_layout([step('a'), step('b', 'running')], {
		columns: 4,
		editable: true,
	});

	expect(
		layout.nodes.map((node) => [node.id, node.kind, node.x, node.y]),
	).toEqual([
		[start_node_id, 'start', 0, 0],
		['a', 'step', 320, 0],
		['b', 'step', 640, 0],
		[add_node_id, 'add', 960, 0],
	]);
	expect(
		layout.edges.map((edge) => [
			edge.source,
			edge.target,
			edge.from,
			edge.to,
			edge.active,
		]),
	).toEqual([
		[start_node_id, 'a', 'right', 'left', false],
		['a', 'b', 'right', 'left', true],
		['b', add_node_id, 'right', 'left', false],
	]);
	expect(layout.rows).toBe(1);
});

test('wraps into rows that turn back, joined top to bottom', () => {
	const layout = canvas_layout([step('a'), step('b'), step('c')], {
		columns: 2,
		editable: false,
	});

	expect(
		layout.nodes.map((node) => [node.id, node.x, node.y]),
	).toEqual([
		[start_node_id, 0, 0],
		['a', 320, 0],
		['b', 320, 170],
		['c', 0, 170],
	]);
	expect(layout.edges.map((edge) => [edge.from, edge.to])).toEqual([
		['right', 'left'],
		['bottom', 'top'],
		['left', 'right'],
	]);
	expect(layout.rows).toBe(2);
});

test('fits at least one column', () => {
	expect(columns_for(0)).toBe(1);
	expect(columns_for(1000)).toBe(2);
});

test('gives an agent the same tone whatever its case', () => {
	expect(agent_tone('Writer')).toBe(agent_tone('writer'));
	expect(agent_tone(null)).toContain('bg-muted');
});

test('finds the step slot nearest a dropped card', () => {
	const layout = canvas_layout([step('a'), step('b'), step('c')], {
		columns: 2,
		editable: true,
	});

	// Slots: a (320, 0), b (320, 170), c (0, 170).
	expect(nearest_step(layout, { x: 300, y: 20 })).toBe(0);
	expect(nearest_step(layout, { x: 40, y: 150 })).toBe(2);
	expect(
		nearest_step(canvas_layout([], { columns: 2, editable: true }), {
			x: 0,
			y: 0,
		}),
	).toBeNull();
});
