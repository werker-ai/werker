import { prefersReducedMotion } from 'svelte/motion';

/** How close to the bottom still counts as following along, in pixels. */
const slack = 80;

/** Whether a scroll area is at or near its bottom. */
export function near_bottom(
	area: Pick<Element, 'scrollTop' | 'scrollHeight' | 'clientHeight'>,
) {
	return (
		area.scrollHeight - area.scrollTop - area.clientHeight <= slack
	);
}

/** The nearest ancestor that scrolls: a dialog's content, or the page. */
function scroll_area(node: HTMLElement): Element {
	for (let at = node.parentElement; at; at = at.parentElement) {
		if (/(auto|scroll)/.test(getComputedStyle(at).overflowY))
			return at;
	}

	return document.scrollingElement ?? document.documentElement;
}

/**
 * Keeps creation's progress in view as it grows: new lines stay in
 * view while the person is at the bottom, and a card that needs them
 * (`data-needs-you`: questions, a brief, set-up) is scrolled to when
 * it appears. Someone who scrolled up to read is not moved by lines.
 */
export function follow_progress(node: HTMLElement) {
	const area = scroll_area(node);
	// The page scrolls the window; its scroll events come from document.
	const target = area === document.scrollingElement ? window : area;
	let following = true;
	let card: Element | null = null;

	const behavior = () =>
		prefersReducedMotion.current ? 'auto' : 'smooth';

	const scrolled = () => (following = near_bottom(area));

	const observer = new MutationObserver(() => {
		const next = node.querySelector('[data-needs-you] > *');

		if (next && next !== card) {
			next.scrollIntoView({ block: 'start', behavior: behavior() });
		} else if (!next && following) {
			// At once: a smooth scroll's own scroll events would read as
			// the person scrolling up.
			area.scrollTo({ top: area.scrollHeight });
		}

		card = next;
	});

	target.addEventListener('scroll', scrolled, { passive: true });
	observer.observe(node, {
		childList: true,
		subtree: true,
		characterData: true,
	});

	return () => {
		observer.disconnect();
		target.removeEventListener('scroll', scrolled);
	};
}
