import { expect, test } from 'vitest';
import {
	axis_cost,
	money,
	number_crunch,
} from './observability-format.ts';

test('small costs do not read as zero', () => {
	expect(money(0)).toBe('$0');
	expect(money(0.0031)).toBe('$0.0031');
	expect(money(0.25)).toBe('$0.25');
	expect(money(12.5)).toBe('$12.50');
});

test('axis labels drop trailing zeros', () => {
	expect(axis_cost(0)).toBe('$0');
	expect(axis_cost(0.002)).toBe('$0.002');
	expect(axis_cost(0.0015)).toBe('$0.0015');
	expect(axis_cost(1.5)).toBe('$1.5');
});

test('counts are short', () => {
	expect(number_crunch(940)).toBe('940');
	expect(number_crunch(12_300)).toBe('12.3k');
	expect(number_crunch(14 / 30)).toBe('0.5');
	expect(number_crunch(0.01)).toBe('0');
});
