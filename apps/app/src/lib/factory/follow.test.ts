import { expect, test } from 'vitest';
import { near_bottom } from './follow.ts';

const view = (scroll_top: number) => ({
	scroll_top,
	scroll_height: 1000,
	client_height: 400,
});

test('at the bottom, or within 80px of it, the feed follows', () => {
	expect(near_bottom(view(600))).toBe(true);
	expect(near_bottom(view(520))).toBe(true);
});

test('scrolled further up to read, it does not', () => {
	expect(near_bottom(view(519))).toBe(false);
	expect(near_bottom(view(0))).toBe(false);
});

test('a feed shorter than its window is always at the bottom', () => {
	expect(
		near_bottom({
			scroll_top: 0,
			scroll_height: 300,
			client_height: 400,
		}),
	).toBe(true);
});
