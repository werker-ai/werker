import type { CanvasStep } from '#lib/workflow/canvas.js';
import { createContext } from 'svelte';

/**
 * What the canvas's cards read: the steps as they are now, the
 * selected step and the add action. Svelte Flow copies node data, so
 * live values reach the cards through context instead.
 */
export type CanvasContext = {
	readonly steps: readonly CanvasStep[];
	readonly selected: string | null;
	add(): void;
};

export const [get_canvas, set_canvas] =
	createContext<CanvasContext>();
