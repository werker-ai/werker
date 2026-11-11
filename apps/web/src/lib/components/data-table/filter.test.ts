import { describe, expect, it } from 'vite-plus/test';
import {
	filter_options,
	filter_rows,
	no_value,
	search_rows,
} from './filter.js';
import type { Column } from './types.js';

type Row = { role: string; mode: string | null; rank: number };

const rows: Row[] = [
	{ role: 'Platform engineer', mode: 'Remote', rank: 2 },
	{ role: 'Data engineer', mode: null, rank: 1 },
	{ role: 'Product designer', mode: 'Hybrid', rank: 2 },
];

const columns: Column<Row>[] = [
	{ key: 'role', label: 'Role', sort: (row) => row.role },
	{
		key: 'mode',
		label: 'Mode',
		sort: (row) => row.rank,
		filter: (row) => row.mode,
	},
];

const roles = (list: Row[]) => list.map((row) => row.role);

describe('filter_rows', () => {
	it('keeps rows whose value is chosen, empty values included', () => {
		expect(
			roles(
				filter_rows(rows, columns, { mode: ['Remote', no_value] }),
			),
		).toEqual(['Platform engineer', 'Data engineer']);
	});

	it('filters nothing when no values are chosen', () => {
		expect(filter_rows(rows, columns, { mode: [] })).toBe(rows);
	});
});

describe('filter_options', () => {
	it('counts each value in the column sort order', () => {
		expect(filter_options(rows, columns[1])).toEqual([
			{ value: no_value, count: 1 },
			{ value: 'Remote', count: 1 },
			{ value: 'Hybrid', count: 1 },
		]);
	});
});

describe('search_rows', () => {
	it('needs every word, in any column, ignoring case', () => {
		expect(
			roles(search_rows(rows, columns, 'ENGINEER remote')),
		).toEqual(['Platform engineer']);
		expect(search_rows(rows, columns, '  ')).toBe(rows);
	});
});
