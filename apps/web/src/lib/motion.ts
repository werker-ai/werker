/** Trace motion, ported from my-pi's pi-observability (`web/src/lib/motion.ts`). */
import { cubicOut } from 'svelte/easing';
import { prefersReducedMotion } from 'svelte/motion';
import {
	fly,
	scale,
	slide,
	type SlideParams,
} from 'svelte/transition';

/** A new run enters above the existing trace cards. */
export function trace_enter(node: Element) {
	return fly(node, {
		y: -8,
		duration: prefersReducedMotion.current ? 0 : 180,
		easing: cubicOut,
	});
}

/** Slide sections open/closed, respecting reduced motion. */
export function slide_open(node: Element, params: SlideParams = {}) {
	return slide(node, {
		duration: prefersReducedMotion.current ? 0 : 220,
		easing: cubicOut,
		...params,
	});
}

/** A picked item's chip grows in, and shrinks away when removed. */
export function chip_change(node: Element) {
	return scale(node, {
		start: 0.85,
		duration: prefersReducedMotion.current ? 0 : 160,
		easing: cubicOut,
	});
}

/** A line of progress arrives from just below its place. */
export function line_enter(node: Element) {
	return fly(node, {
		y: 6,
		duration: prefersReducedMotion.current ? 0 : 220,
		easing: cubicOut,
	});
}
