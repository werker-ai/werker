import { expect, test } from 'vitest';
import { range_of } from './range.ts';

const at = (search: string) => range_of(new URLSearchParams(search));

test('the range is read from the address, else the last 7 days', () => {
	expect(at('?range=30d')).toBe('30d');
	expect(at('?range=1y')).toBe('7d');
	expect(at('')).toBe('7d');
});
