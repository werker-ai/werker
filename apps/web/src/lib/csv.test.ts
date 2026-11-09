import { expect, test } from 'vitest';
import { parse_csv } from './csv.ts';

test('splits rows and fields', () => {
	expect(parse_csv('a,b\n1,2\n')).toEqual([
		['a', 'b'],
		['1', '2'],
	]);
});

test('keeps quoted commas, quotes and line breaks', () => {
	expect(
		parse_csv('name,note\r\n"Smith, J","said ""hi""\nthen left"'),
	).toEqual([
		['name', 'note'],
		['Smith, J', 'said "hi"\nthen left'],
	]);
});

test('reads tab separated values and stops at the row limit', () => {
	expect(
		parse_csv('a\tb\n1\t2\n3\t4', { delimiter: '\t', max_rows: 2 }),
	).toEqual([
		['a', 'b'],
		['1', '2'],
	]);
});
