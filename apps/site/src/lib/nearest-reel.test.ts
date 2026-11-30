import { expect, test } from 'vitest';
import { nearest_reel } from './nearest-reel.ts';

const box = (top: number, height = 400) => ({
	top,
	bottom: top + height,
	height,
});

test('one reel plays when several are on screen: the nearest to the middle', () => {
	expect(nearest_reel([box(-100), box(400), box(900)], 1000)).toBe(1);
	expect(nearest_reel([box(0), box(560)], 1000)).toBe(1);
});

test('a reel that is mostly off the screen does not play', () => {
	expect(nearest_reel([box(-300), box(900)], 1000)).toBeUndefined();
	expect(nearest_reel([box(-200), box(950)], 1000)).toBe(0);
});

test('a hidden reel does not play', () => {
	expect(nearest_reel([box(500, 0)], 1000)).toBeUndefined();
});
