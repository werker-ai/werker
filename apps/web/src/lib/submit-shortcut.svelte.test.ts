import { afterEach, describe, expect, it, vi } from 'vitest';
import { submit_on_shortcut } from './submit-shortcut.js';

function mount(html: string) {
	document.body.innerHTML = html;
}

function press(selector: string, init: KeyboardEventInit = {}) {
	const event = new KeyboardEvent('keydown', {
		key: 'Enter',
		ctrlKey: true,
		bubbles: true,
		cancelable: true,
		...init,
	});

	document.querySelector(selector)?.dispatchEvent(event);

	return event;
}

function listen() {
	const handled: boolean[] = [];

	const listener = (event: KeyboardEvent) =>
		handled.push(submit_on_shortcut(event));

	window.addEventListener('keydown', listener);

	return {
		handled,
		stop: () => window.removeEventListener('keydown', listener),
	};
}

function on_submit(selector: string) {
	const submitted = vi.fn((event: Event) => event.preventDefault());

	document
		.querySelector(selector)
		?.addEventListener('submit', submitted);

	return submitted;
}

describe('submit shortcut', () => {
	let stop = () => {};

	afterEach(() => {
		stop();
		document.body.innerHTML = '';
	});

	it('submits the form a field is in, with Ctrl or ⌘', () => {
		mount(
			'<form><textarea></textarea><button type="submit">Save</button></form>',
		);
		const submitted = on_submit('form');

		({ stop } = listen());

		press('textarea');
		press('textarea', { ctrlKey: false, metaKey: true });

		expect(submitted).toHaveBeenCalledTimes(2);
	});

	it('leaves plain Enter and Shift+Enter alone', () => {
		mount(
			'<form><textarea></textarea><button type="submit">Save</button></form>',
		);
		const submitted = on_submit('form');
		const listening = listen();

		stop = listening.stop;

		press('textarea', { ctrlKey: false });
		press('textarea', { ctrlKey: false, shiftKey: true });

		expect(submitted).not.toHaveBeenCalled();
		expect(listening.handled).toEqual([false, false]);
	});

	it('does not submit when the submit button is disabled', () => {
		mount(
			'<form><input /><button type="submit" disabled>Save</button></form>',
		);
		const submitted = on_submit('form');

		({ stop } = listen());

		const event = press('input');

		expect(submitted).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(true);
	});

	it('does not submit twice when the field already handled Enter', () => {
		mount(
			'<form><textarea></textarea><button type="submit">Send</button></form>',
		);
		const submitted = on_submit('form');

		document
			.querySelector('textarea')
			?.addEventListener('keydown', (event) =>
				event.preventDefault(),
			);
		({ stop } = listen());

		press('textarea');

		expect(submitted).not.toHaveBeenCalled();
	});

	it('clicks the named button for a field outside a form', () => {
		mount(
			`<div data-submit-scope>
				<input id="outer" />
				<button type="button" data-submit id="save">Save</button>
				<div data-submit-scope>
					<input id="inner" />
					<button type="button" data-submit id="save-key">Save key</button>
				</div>
			</div>
			<input id="search" />`,
		);
		const clicked: string[] = [];

		for (const button of document.querySelectorAll('button'))
			button.addEventListener('click', () => clicked.push(button.id));

		const listening = listen();

		stop = listening.stop;

		press('#inner');
		press('#search');

		expect(clicked).toEqual(['save-key']);
		expect(listening.handled).toEqual([true, false]);
	});

	it('ignores the shortcut on a button', () => {
		mount(
			'<form><input /><button type="button" id="cancel">Cancel</button><button type="submit">Save</button></form>',
		);
		const submitted = on_submit('form');

		({ stop } = listen());

		press('#cancel');

		expect(submitted).not.toHaveBeenCalled();
	});
});
