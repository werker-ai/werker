type Scrolled = Pick<Element, 'scrollHeight' | 'clientHeight'>;

/** The nearest to `top` that a box can be scrolled to. */
export const scroll_limit = (box: Scrolled, top: number) =>
	Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));

/** Whether a box scrolls by itself, up and down. */
export const scrolls = (box: Element) =>
	/auto|scroll/.test(getComputedStyle(box).overflowY);
