import { mark_focus } from './marks.ts';
import { scrolls } from './scroll.ts';

export const visible = (el: Element) => {
	const box = el.getBoundingClientRect();

	return box.width > 0 && box.height > 0;
};

/** An element's box in the page's own coordinates, also inside a tab. */
export const page_box = (el: Element) => {
	const box = el.getBoundingClientRect();

	// Not for the stage's own elements: the site runs the stage in an
	// iframe too, and where that is on the site is not its concern.
	if (el.ownerDocument === document) return box;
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

/**
 * What scrolls the app's page under its top bar (its panel, or on a
 * phone the document), and how far above or below what is seen of it
 * an element is; null outside the page.
 */
export const page_panel = (el: Element) => {
	const inset = el.closest('[data-slot=sidebar-inset]');
	const bar = inset?.querySelector('header');

	if (!inset || !bar || bar.contains(el)) return null;
	const own = scrolls(inset);
	const panel = own ? inset : document.documentElement;

	const bottom = own
		? inset.getBoundingClientRect().bottom
		: innerHeight;

	const box = el.getBoundingClientRect();

	return {
		panel,
		above: box.top - bar.getBoundingClientRect().bottom,
		below: box.bottom - bottom,
	};
};

/**
 * What scrolls an element sideways, and how far before or after what
 * is seen of it the element is; null if nothing does.
 */
export const side_panel = (el: Element) => {
	const box = el.getBoundingClientRect();

	for (
		let panel = el.parentElement;
		panel;
		panel = panel.parentElement
	)
		if (
			panel.scrollWidth > panel.clientWidth &&
			/auto|scroll/.test(getComputedStyle(panel).overflowX)
		) {
			const seen = panel.getBoundingClientRect();

			return {
				panel,
				before: box.left - seen.left,
				after: box.right - seen.right,
			};
		}

	return null;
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

type TextField = HTMLInputElement | HTMLTextAreaElement;

/** In its own window: a tab has its own copies of the DOM classes. */
const is_text_field = (el: Element | null): el is TextField => {
	const view = el?.ownerDocument.defaultView;

	return (
		!!view &&
		(el instanceof view.HTMLTextAreaElement ||
			el instanceof view.HTMLInputElement)
	);
};

/** What a reel types into: the field last clicked, focused or not. */
let field: TextField | undefined;

const typed_field = () => {
	if (field?.isConnected) return field;
	const el = document.activeElement;

	return is_text_field(el) ? el : undefined;
};

/** A reel has no real mouse: the events one would cause. */
export const mouse_down = (el: Element) =>
	press(el, ['pointerdown', 'mousedown']);

export const mouse_up = (el: Element) => {
	press(el, ['pointerup', 'mouseup']);

	if (is_text_field(el)) field = el;
	const view = el.ownerDocument.defaultView;

	if (!view || !(el instanceof view.HTMLElement)) return;

	// A tab's own focus() is the real one (quiet.ts).
	if (view === window) el.focus();
	else mark_focus(el);
	// A label's own click would focus its field for real.
	const clicked = el.closest('label')?.control ?? el;

	// `detail: 1`, a mouse's click: a menu opened on pointerdown takes a
	// click without it for a key press, and closes again.
	clicked.dispatchEvent(
		new MouseEvent('click', {
			bubbles: true,
			cancelable: true,
			detail: 1,
		}),
	);
};

/** Selects what is in the field being typed into. */
export const select_field = () => {
	const el = typed_field();
	el?.setSelectionRange(0, el.value.length);
};

/** A reel has no real keyboard: writes into the field. */
export const press_key = (key: string) => {
	const el = typed_field();

	if (!el) return;

	if (key.length > 1) {
		const pressed = new KeyboardEvent('keydown', {
			key,
			bubbles: true,
			cancelable: true,
		});

		// As a browser does when nothing on the page handles it.
		if (
			el.dispatchEvent(pressed) &&
			key === 'Enter' &&
			el.type !== 'textarea'
		)
			el.form?.requestSubmit();

		return;
	}

	el.setRangeText(
		key,
		el.selectionStart ?? el.value.length,
		el.selectionEnd ?? el.value.length,
		'end',
	);
	el.dispatchEvent(new InputEvent('input', { bubbles: true }));
};
