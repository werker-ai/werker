import { focus_mark, hover_mark } from '../kit/marked-css.ts';

let hovered = new Set<Element>();
let over: Element | null = null;
let was_at = '';

/** What is at a point, in an open tab too. */
function at_point(x: number, y: number) {
	const el = document.elementFromPoint(x, y);

	if (!(el instanceof HTMLIFrameElement)) return el;
	const box = el.getBoundingClientRect();

	return (
		el.contentDocument?.elementFromPoint(x - box.x, y - box.y) ?? el
	);
}

const tell = (el: Element, kind: string, at: MouseEventInit) =>
	el.dispatchEvent(
		new PointerEvent(kind, { ...at, pointerType: 'mouse' }),
	);

/**
 * Marks what is at a point, and tells it, as the browser does under a
 * mouse: buttons light up and tooltips open.
 */
export function mark_hover(x: number, y: number) {
	const top = at_point(x, y);
	const next = new Set<Element>();

	for (let el = top; el; el = el.parentElement) next.add(el);

	const at = { clientX: x, clientY: y };

	const left = [...hovered].filter((el) => !next.has(el));
	const entered = [...next].filter((el) => !hovered.has(el));

	for (const el of left) {
		el.removeAttribute(hover_mark);
		tell(el, 'pointerleave', at);
	}

	for (const el of entered) {
		el.setAttribute(hover_mark, '');
		tell(el, 'pointerenter', at);
	}

	if (top !== over) {
		if (over) tell(over, 'pointerout', { ...at, bubbles: true });

		if (top) tell(top, 'pointerover', { ...at, bubbles: true });
	}

	if (top && was_at !== `${x},${y}`)
		tell(top, 'pointermove', { ...at, bubbles: true });

	hovered = next;
	over = top;
	was_at = `${x},${y}`;
}

/** Marks the field with focus; a click elsewhere takes it away. */
export function mark_focus(el: Element) {
	for (const marked of el.ownerDocument.querySelectorAll(
		`[${focus_mark}]`,
	))
		marked.removeAttribute(focus_mark);

	// A mouse click shows a ring on a field, not on a button.
	if (el.matches('input, textarea')) el.setAttribute(focus_mark, '');
}
