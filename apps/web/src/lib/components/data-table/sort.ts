import * as v from 'valibot';
import type { Column, SortDirection, SortValue } from './types.js';

const collator = new Intl.Collator('en-GB', {
	numeric: true,
	sensitivity: 'base',
});

const number = v.number();

const compare = (a: SortValue, b: SortValue) =>
	v.is(number, a) && v.is(number, b)
		? a - b
		: collator.compare(String(a), String(b));

/** A stable sort; empty values go last in either direction. */
export function sort_rows<Row>(
	rows: Row[],
	column: Column<Row> | undefined,
	direction: SortDirection,
) {
	const value = column?.sort;

	if (!value) return rows;
	const sign = direction === 'ascending' ? 1 : -1;

	return rows
		.map((row) => ({ row, key: value(row) }))
		.sort((a, b) =>
			a.key === null || b.key === null
				? Number(a.key === null) - Number(b.key === null)
				: sign * compare(a.key, b.key),
		)
		.map(({ row }) => row);
}
