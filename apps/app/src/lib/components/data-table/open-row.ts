import { goto, preloadData } from '$app/navigation';

/** How long the pointer rests on a row before its page loads. */
const preload_delay_ms = 20;

let waiting: ReturnType<typeof setTimeout> | undefined;

/**
 * Starts loading a row's page once the pointer rests on the row, as a
 * link does with `data-sveltekit-preload-data="hover"` (app.html), so
 * opening it waits less. Passing over rows on the way somewhere else
 * loads nothing.
 */
export function preload_row(url: string) {
	clearTimeout(waiting);
	waiting = setTimeout(() => {
		// A page that fails to load says so when it is opened.
		preloadData(url).catch(() => undefined);
	}, preload_delay_ms);
}

/** The pointer left the row before its page started loading. */
export function cancel_preload() {
	clearTimeout(waiting);
}

/**
 * Opens a row's page. Links, buttons, menus and checkboxes in a cell keep
 * their own click; selecting text does not navigate; Ctrl or Cmd opens a
 * new tab.
 */
export function open_row(event: MouseEvent, url: string) {
	const target = event.target;

	if (!(target instanceof Element)) return;

	if (
		target.closest(
			'a, button, input, [role="menuitem"], [data-select]',
		) ||
		getSelection()?.toString()
	)
		return;

	if (event.ctrlKey || event.metaKey)
		window.open(url, '_blank', 'noopener');
	else void goto(url);
}
