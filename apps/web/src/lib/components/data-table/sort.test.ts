import { describe, expect, it } from 'vite-plus/test';
import { sort_rows } from './sort.js';
import type { Column } from './types.js';

type Row = { name: string; size: number | null };

const rows: Row[] = [
	{ name: 'item 10', size: 3 },
	{ name: 'Item 2', size: null },
	{ name: 'item 1', size: 1 },
];

const name: Column<Row> = {
	key: 'name',
	label: 'Name',
	sort: (row) => row.name,
};

const size: Column<Row> = {
	key: 'size',
	label: 'Size',
	sort: (row) => row.size,
};

describe('sort_rows', () => {
	it('keeps arrival order without a sortable column', () => {
		expect(sort_rows(rows, undefined, 'ascending')).toBe(rows);
		expect(
			sort_rows(rows, { key: 'x', label: 'X' }, 'descending'),
		).toBe(rows);
	});

	it('compares text by number and ignores case', () => {
		expect(
			sort_rows(rows, name, 'ascending').map((row) => row.name),
		).toEqual(['item 1', 'Item 2', 'item 10']);
	});

	it('puts empty values last in both directions', () => {
		expect(
			sort_rows(rows, size, 'ascending').map((row) => row.size),
		).toEqual([1, 3, null]);
		expect(
			sort_rows(rows, size, 'descending').map((row) => row.size),
		).toEqual([3, 1, null]);
	});
});
