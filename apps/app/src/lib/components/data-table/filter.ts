import { table_copy } from '#lib/messaging.js';
import type { ListQuery } from '@werkerai/domain';
import * as v from 'valibot';
import type { Column } from './types.js';

/** Chosen values per column key; an empty or missing list filters nothing. */
export type Filters = ListQuery['filters'];

export const no_value = table_copy.not_stated;

const number = v.number();
const text = v.string();

const value_of = <Row>(column: Column<Row>, row: Row) =>
	column.filter?.(row) ?? no_value;

export function filter_rows<Row>(
	rows: Row[],
	columns: Column<Row>[],
	filters: Filters,
) {
	const active = columns.filter(
		(column) => column.filter && filters[column.key]?.length,
	);

	if (!active.length) return rows;

	return rows.filter((row) =>
		active.every((column) =>
			filters[column.key]?.includes(value_of(column, row)),
		),
	);
}

/**
 * Each value in the column with how many rows have it, in the column's
 * sort order when it has one.
 */
export function filter_options<Row>(
	rows: Row[],
	column: Column<Row>,
) {
	const options = new Map<
		string,
		{ value: string; count: number; row: Row }
	>();

	for (const row of rows) {
		const value = value_of(column, row);
		const option = options.get(value);

		if (option) option.count += 1;
		else options.set(value, { value, count: 1, row });
	}

	const list = [...options.values()];
	const sort = column.sort;

	const compare = (
		a: (typeof list)[number],
		b: (typeof list)[number],
	) => {
		const x = sort?.(a.row) ?? a.value;
		const y = sort?.(b.row) ?? b.value;

		return v.is(number, x) && v.is(number, y)
			? x - y
			: String(x).localeCompare(String(y), 'en-GB');
	};

	return list
		.sort(compare)
		.map(({ value, count }) => ({ value, count }));
}

/** Rows where any column's text, filter value or text sort value has every word. */
export function search_rows<Row>(
	rows: Row[],
	columns: Column<Row>[],
	term: string,
) {
	const words = term
		.toLocaleLowerCase('en-GB')
		.split(/\s+/)
		.filter(Boolean);

	if (!words.length) return rows;

	return rows.filter((row) => {
		const haystack = columns
			.flatMap((column) => {
				const sorted = column.sort?.(row);

				return [
					column.text?.(row),
					column.filter?.(row),
					v.is(text, sorted) ? sorted : null,
				];
			})
			.filter(Boolean)
			.join(' ')
			.toLocaleLowerCase('en-GB');

		return words.every((word) => haystack.includes(word));
	});
}
