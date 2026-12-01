import { afterEach, describe, expect, it } from 'vitest';
import {
	highlight_search,
	marked_parts,
	word_spans,
} from './highlight.ts';

describe('marked_parts', () => {
	it('marks each word, in any case, and keeps the whole text', () => {
		const parts = marked_parts(
			'Run a sandbox. Sandboxes run.',
			'sandbox RUN',
		);

		expect(
			parts.filter((part) => part.found).map((part) => part.text),
		).toEqual(['Run', 'sandbox', 'Sandbox', 'run']);
		expect(parts.map((part) => part.text).join('')).toBe(
			'Run a sandbox. Sandboxes run.',
		);
	});

	it('marks nothing for an empty search', () => {
		expect(marked_parts('text', ' ')).toEqual([
			{ text: 'text', found: false },
		]);
	});
});

describe('word_spans', () => {
	it('joins words that overlap', () => {
		expect(word_spans('sandboxes', ['sandbox', 'boxes'])).toEqual([
			{ start: 0, end: 9 },
		]);
	});
});

describe('highlight_search', () => {
	afterEach(() => document.body.replaceChildren());

	function article() {
		const element = document.createElement('article');

		element.innerHTML =
			'<h2 id="a">Keys</h2><p>A key.</p><h3>More keys</h3><p>x</p><h2 id="b">Next</h2><p>key</p>';
		document.body.append(element);

		return element;
	}

	const found = (element: Element) =>
		[...element.querySelectorAll('[data-found]')].map(
			(block) => block.textContent,
		);

	it('marks the section it opened at and every word, then clears', () => {
		const element = article();
		const clear = highlight_search(element, 'key', 'a');

		expect(found(element)).toEqual([
			'Keys',
			'A key.',
			'More keys',
			'x',
		]);
		expect(CSS.highlights.get('doc-search')?.size).toBe(4);

		clear?.();
		expect(found(element)).toEqual([]);
		expect(CSS.highlights.has('doc-search')).toBe(false);
	});

	it('does nothing without a search', () => {
		const element = article();

		expect(highlight_search(element, '', 'a')).toBeUndefined();
		expect(found(element)).toEqual([]);
	});
});
