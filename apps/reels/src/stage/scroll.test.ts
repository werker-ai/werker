import { expect, test } from 'vitest';
import { scroll_limit } from './scroll.ts';

test('a box is not scrolled past its ends', () => {
	const box = { scrollHeight: 900, clientHeight: 700 };

	expect(scroll_limit(box, 120)).toBe(120);
	expect(scroll_limit(box, 342)).toBe(200);
	expect(scroll_limit(box, -24)).toBe(0);
	expect(
		scroll_limit({ scrollHeight: 720, clientHeight: 720 }, 342),
	).toBe(0);
});
