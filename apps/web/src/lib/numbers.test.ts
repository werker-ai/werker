import { expect, test } from 'vitest';
import { format_cost } from './numbers.ts';

test('small costs do not read as zero', () => {
	expect(format_cost(0)).toBe('$0');
	expect(format_cost(0.0031)).toBe('$0.0031');
	expect(format_cost(0.25)).toBe('$0.25');
	expect(format_cost(12.5)).toBe('$12.50');
});
