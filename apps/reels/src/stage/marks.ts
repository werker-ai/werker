import { focus_mark, hover_mark } from '../kit/marked-css.ts';

let hovered = new Set<Element>();

/** Marks what is at a point, as the browser does under a mouse. */
export function mark_hover(x: number, y: number) {
	const next = new Set<Element>();

	for (
		let el = document.elementFromPoint(x, y);
		el;
		el = el.parentElement
	)
		next.add(el);

	for (const el of hovered)
		if (!next.has(el)) el.removeAttribute(hover_mark);

	for (const el of next)
		if (!hovered.has(el)) el.setAttribute(hover_mark, '');

	hovered = next;
}

/** Marks the field with focus; a click elsewhere takes it away. */
export function mark_focus(el: Element) {
	for (const marked of document.querySelectorAll(`[${focus_mark}]`))
		marked.removeAttribute(focus_mark);

	// A mouse click shows a ring on a field, not on a button.
	if (el.matches('input, textarea')) el.setAttribute(focus_mark, '');
}
