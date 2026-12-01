type Scrolled = Pick<Element, 'scrollHeight' | 'clientHeight'>;

/** The nearest to `top` that a box can be scrolled to. */
export const scroll_limit = (box: Scrolled, top: number) =>
	Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));

/** Space left around an element that was scrolled to. */
const room = 24;

/**
 * How far to scroll to show an element that starts `above` below the
 * top of what is seen and ends `below` past its bottom. One taller
 * than what is seen is shown from its top.
 */
export function needed_scroll(above: number, below: number) {
	if (above < 0) return above - room;

	if (below <= 0) return 0;

	return Math.max(0, Math.min(below, above - 2 * room) + room);
}

/** Whether a box scrolls by itself, up and down. */
export const scrolls = (box: Element) =>
	/auto|scroll/.test(getComputedStyle(box).overflowY);
