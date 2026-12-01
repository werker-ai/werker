import { mark_focus } from './marks.ts';
import { scroll_limit, scrolls } from './scroll.ts';

/** Scrolls one box so that `el` is in it. */
const scroll_box = (box: Element, el: Element, block: string) => {
	const is_page = box === document.scrollingElement;
	const top = is_page ? 0 : box.getBoundingClientRect().top;
	const bottom = top + box.clientHeight;
	const at = el.getBoundingClientRect();

	if (block === 'start') box.scrollTop += at.top - top;
	else if (block === 'end') box.scrollTop += at.bottom - bottom;
	else if (at.top < top) box.scrollTop += at.top - top;
	else if (at.bottom > bottom) box.scrollTop += at.bottom - bottom;
};

/** The boxes around an element that scroll, the nearest first. */
function* scrolled_by(el: Element) {
	for (let box = el.parentElement; box; box = box.parentElement)
		if (box === document.scrollingElement || scrolls(box)) yield box;
}

/**
 * On an iPhone a reel was seen scrolled past its page's end, by what
 * it had asked for. Nothing here, the app included, gets to ask.
 */
function keep_scroll_inside() {
	const own = Object.getOwnPropertyDescriptor(
		Element.prototype,
		'scrollTop',
	);

	Object.defineProperty(Element.prototype, 'scrollTop', {
		...own,
		set(this: Element, top: number) {
			own?.set?.call(this, scroll_limit(this, top));
		},
	});

	Object.assign(Element.prototype, {
		scrollTo(this: Element, to: ScrollToOptions) {
			// The browser's own, under its other name.
			this.scroll({
				...to,
				...(to.top !== undefined && {
					top: scroll_limit(this, to.top),
				}),
			});
		},
	});
}

/**
 * Inside another page, keeps the stage to itself: a real `focus()`
 * would take focus from that page, and a real `scrollIntoView()` would
 * scroll it.
 */
export function keep_to_itself() {
	if (window === window.parent) return;
	keep_scroll_inside();

	Object.assign(HTMLElement.prototype, {
		focus(this: HTMLElement, options?: FocusOptions) {
			mark_focus(this);

			if (!options?.preventScroll) this.scrollIntoView();
			this.dispatchEvent(new FocusEvent('focus'));
			this.dispatchEvent(
				new FocusEvent('focusin', { bubbles: true }),
			);
		},
	});

	Object.assign(Element.prototype, {
		scrollIntoView(this: Element, options?: ScrollIntoViewOptions) {
			for (const box of scrolled_by(this))
				scroll_box(box, this, options?.block ?? 'nearest');
		},
	});
}
