import { goto } from '$app/navigation';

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
