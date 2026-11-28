import { expect, test } from 'vitest';
import { axis_cost, format_cost } from './numbers.ts';

test('small costs do not read as zero', () => {
	expect(format_cost(0)).toBe('$0');
	expect(format_cost(0.0031)).toBe('$0.0031');
	expect(format_cost(0.25)).toBe('$0.25');
	expect(format_cost(12.5)).toBe('$12.50');
});

test('axis labels drop trailing zeros', () => {
	expect(axis_cost(0)).toBe('$0');
	expect(axis_cost(0.002)).toBe('$0.002');
	expect(axis_cost(0.0015)).toBe('$0.0015');
	expect(axis_cost(1.5)).toBe('$1.5');
});
