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

/** A navigation between two routes, as SvelteKit's onNavigate gives it. */
type RouteChange = {
	readonly from: {
		readonly route: { readonly id: string | null };
	} | null;
	readonly to: {
		readonly route: { readonly id: string | null };
	} | null;
	readonly complete: Promise<void>;
};

const creation_routes = /^\/\(app\)\/new(\/|$)/;

/** True when a navigation stays within New and the creation page. */
export function within_creation(navigation: RouteChange): boolean {
	const [from, to] = [
		navigation.from?.route.id,
		navigation.to?.route.id,
	];

	return (
		!!from &&
		!!to &&
		from !== to &&
		creation_routes.test(from) &&
		creation_routes.test(to)
	);
}

/**
 * Runs the change from New to the creation page (and back) as one view
 * transition, where the browser has them and motion is wanted. Returns
 * what onNavigate waits for before it swaps the page.
 */
export function creation_motion(
	navigation: RouteChange,
): Promise<void> | undefined {
	if (
		!within_creation(navigation) ||
		prefersReducedMotion.current ||
		!document.startViewTransition
	)
		return undefined;

	return new Promise((resolve) => {
		document.startViewTransition(async () => {
			resolve();
			await navigation.complete;
		});
	});
}
