import { expect, test } from 'vitest';
import { table_copy } from './table.ts';

test('a count of one reads in the singular', () => {
	expect(table_copy.count(1, 1, 'agents')).toBe('1 agent');
	expect(table_copy.count(1, 1, 'factories')).toBe('1 factory');
	expect(table_copy.count(1, 2, 'runs')).toBe('1 of 2 runs');
	expect(table_copy.count(0, 0, 'decisions')).toBe('0 decisions');
});
