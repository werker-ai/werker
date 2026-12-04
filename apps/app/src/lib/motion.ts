/** Trace motion, ported from my-pi's pi-observability (`web/src/lib/motion.ts`). */
import { cubicOut } from 'svelte/easing';
import { prefersReducedMotion } from 'svelte/motion';
import {
	fade,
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

/** A layer over the whole page, such as where files can be dropped. */
export function overlay_show(node: Element) {
	return fade(node, {
		duration: prefersReducedMotion.current ? 0 : 150,
		easing: cubicOut,
	});
}

/**
 * Something that says the app is busy shows only once the wait is long
 * enough to notice, so a quick change does not flash it. The wait stays
 * under reduced motion; only the fade goes.
 */
export function wait_show(node: Element) {
	return fade(node, {
		delay: 150,
		duration: prefersReducedMotion.current ? 0 : 150,
	});
}
