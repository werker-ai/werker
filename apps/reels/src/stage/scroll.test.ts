import { expect, test } from 'vitest';
import { needed_scroll, scroll_limit } from './scroll.ts';

test('a box is not scrolled past its ends', () => {
	const box = { scrollHeight: 900, clientHeight: 700 };

	expect(scroll_limit(box, 120)).toBe(120);
	expect(scroll_limit(box, 342)).toBe(200);
	expect(scroll_limit(box, -24)).toBe(0);
	expect(
		scroll_limit({ scrollHeight: 720, clientHeight: 720 }, 342),
	).toBe(0);
});

test('an element is scrolled to only as far as it needs', () => {
	expect(needed_scroll(100, -50)).toBe(0);
	expect(needed_scroll(-30, -400)).toBe(-54);
	expect(needed_scroll(400, 60)).toBe(84);
});

test('one taller than what is seen is shown from its top', () => {
	expect(needed_scroll(300, 500)).toBe(276);
	expect(needed_scroll(10, 200)).toBe(0);
});
