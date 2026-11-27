/**
 * Ctrl+Enter (⌘+Enter on a Mac) in a field submits what the field
 * belongs to, as it does on GitHub. One listener on the window (see
 * routes/+layout.svelte) covers every page.
 *
 * A field in a `<form>` submits the form through its first submit
 * button. A field that saves through a button outside a form names
 * it: the button carries `data-submit` and a shared ancestor carries
 * `data-submit-scope`. A disabled button submits nothing.
 */
export const submit_scope = 'data-submit-scope';
export const submit_button = 'data-submit';

type SubmitControl = HTMLButtonElement | HTMLInputElement;

function is_field(target: EventTarget | null): target is HTMLElement {
	return (
		target instanceof HTMLInputElement ||
		target instanceof HTMLTextAreaElement ||
		target instanceof HTMLSelectElement ||
		(target instanceof HTMLElement && target.isContentEditable)
	);
}

function is_submit(element: Element): element is SubmitControl {
	return (
		(element instanceof HTMLButtonElement ||
			element instanceof HTMLInputElement) &&
		element.type === 'submit'
	);
}

function submit_form(form: HTMLFormElement) {
	const button = Array.from(form.elements).find(is_submit);

	if (button?.disabled) return;
	form.requestSubmit(button);
}

/** Returns whether the key press was the shortcut in a field. */
export function submit_on_shortcut(event: KeyboardEvent): boolean {
	if (
		event.key !== 'Enter' ||
		!(event.ctrlKey || event.metaKey) ||
		event.defaultPrevented ||
		event.isComposing ||
		event.repeat ||
		!is_field(event.target)
	)
		return false;

	const field = event.target;
	const form = field.closest('form');
	const scope = field.closest(`[${submit_scope}]`);

	// The nearer of the two owns the field.
	if (form && !(scope && form.contains(scope))) {
		event.preventDefault();
		submit_form(form);

		return true;
	}

	const button = scope?.querySelector(`[${submit_button}]`);

	if (!(button instanceof HTMLButtonElement)) return false;

	event.preventDefault();

	if (!button.disabled) button.click();

	return true;
}
