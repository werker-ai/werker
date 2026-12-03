import {
	StorageRequestError,
	type Cursor,
	type Page,
	type ScanOrder,
} from '@earendil-works/pi-durable';
import * as v from 'valibot';

// Pi Durable's scan helpers (storage/scan.js and storage/sqlite/storage.js),
// which the package does not export.

/** Where a scan starts: its order and the last id a previous page returned. */
export type ScanStart = {
	order: ScanOrder;
	after: number | undefined;
};

const scan_order = v.picklist(['ascending', 'descending']);

/** A cursor this storage made: the last id a page returned, and its order. */
const stored_cursor = v.object({
	after: v.pipe(v.number(), v.safeInteger()),
	order: v.optional(scan_order),
});

/** The cursor a caller passed back, or a refusal of one this storage did not make. */
function parse_cursor(cursor: Cursor) {
	const parsed = v.safeParse(stored_cursor, cursor);

	if (!parsed.success)
		throw new StorageRequestError('Invalid storage cursor');

	return parsed.output;
}

/**
 * A scan's order and position. A cursor continues in the order it was
 * made with; a query asking for the other order is refused.
 */
export function scan_start(
	requested: ScanOrder | undefined,
	cursor: Cursor | undefined,
	fallback: ScanOrder,
): ScanStart {
	if (!v.is(v.optional(scan_order), requested))
		throw new StorageRequestError(
			`Invalid scan order: ${String(requested)}`,
		);

	if (cursor === undefined)
		return { order: requested ?? fallback, after: undefined };

	const { after, order: stored } = parse_cursor(cursor);
	const order = stored ?? fallback;

	if (requested !== undefined && requested !== order)
		throw new StorageRequestError(
			`The cursor continues a ${order} scan; the query asks for ${requested}`,
		);

	return { order, after };
}

/** The id a document scan's cursor continues after (they have no order). */
export function cursor_id(cursor: Cursor | undefined) {
	return cursor?.after === undefined
		? undefined
		: parse_cursor(cursor).after;
}

/** A page of `limit` items from `limit + 1` read, with a cursor when more remain. */
export function page<T extends { id: number }>(
	values: readonly T[],
	limit: number,
	order: ScanOrder = 'ascending',
): Page<T, Cursor> {
	const items = values.slice(0, limit);
	const last = items.at(-1);

	if (values.length <= limit || last === undefined) return { items };

	return { items, next: { after: last.id, order } };
}
