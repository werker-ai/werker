export const visible = (el: Element) => {
	const box = el.getBoundingClientRect();

	return box.width > 0 && box.height > 0;
};

/** An element's box in the page's own coordinates, also inside a tab. */
export const page_box = (el: Element) => {
	const box = el.getBoundingClientRect();
	const outer = el.ownerDocument.defaultView?.frameElement;

	if (!outer) return box;
	const at = outer.getBoundingClientRect();

	return new DOMRect(
		at.x + box.x,
		at.y + box.y,
		box.width,
		box.height,
	);
};

const by_text = (text: string, root: Document) =>
	[...root.querySelectorAll('body *')].findLast(
		(el) =>
			!el.closest('[data-reel]') &&
			el.textContent?.trim() === text &&
			visible(el),
	);

/** A selector, or `text=Label`; undefined while it is not shown. */
export const shown_element = (query: string, root: Document) =>
	query.startsWith('text=')
		? by_text(query.slice(5), root)
		: [...root.querySelectorAll(query)].find(visible);

const press = (el: Element, kinds: readonly string[]) => {
	for (const kind of kinds)
		el.dispatchEvent(
			new PointerEvent(kind, {
				bubbles: true,
				cancelable: true,
				button: 0,
				pointerType: 'mouse',
			}),
		);
};

/** A preview has no real mouse: the events one would cause. */
export const preview_down = (el: Element) =>
	press(el, ['pointerdown', 'mousedown']);

export const preview_up = (el: Element) => {
	press(el, ['pointerup', 'mouseup']);
	const view = el.ownerDocument.defaultView;

	if (!view || !(el instanceof view.HTMLElement)) return;
	el.focus();
	el.click();
};

/** A preview has no real keyboard: writes into what has focus. */
export const preview_key = (key: string) => {
	const el = document.activeElement;

	if (
		!(el instanceof HTMLTextAreaElement) &&
		!(el instanceof HTMLInputElement)
	)
		return;
	el.setRangeText(
		key,
		el.selectionStart ?? el.value.length,
		el.selectionEnd ?? el.value.length,
		'end',
	);
	el.dispatchEvent(new InputEvent('input', { bubbles: true }));
};
