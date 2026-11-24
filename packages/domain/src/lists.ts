/** How many rows a page of a list can hold; the first is the smallest. */
export const list_page_sizes = [25, 50, 100, 200] as const;

export type ListPageSize = (typeof list_page_sizes)[number];

export const default_page_size: ListPageSize = 50;

export type ListSort = {
	/** A column's key. */
	readonly key: string;
	readonly direction: 'ascending' | 'descending';
};

/**
 * What a list shows: the words searched for, the values chosen per
 * column, the order, and which page of how many rows.
 */
export type ListQuery = {
	readonly search: string;
	/** Chosen values per column key; an empty list filters nothing. */
	readonly filters: Readonly<Record<string, string[]>>;
	/** Null keeps the list's own order, such as newest first. */
	readonly sort: ListSort | null;
	/** From 0. */
	readonly page: number;
	readonly page_size: ListPageSize;
};

/** A value a column can be filtered by, with how many rows have it. */
export type ListOption = {
	readonly value: string;
	readonly count: number;
};

/** One page of a list that is searched, filtered and sorted where it is stored. */
export type ListPage<Row> = {
	readonly rows: readonly Row[];
	/** The page these rows are: the one asked for, or the last there is. */
	readonly page: number;
	/** Rows matching the search and filters, on every page. */
	readonly total: number;
	/** Every row in the list, whatever the search and filters. */
	readonly all: number;
	/** Per filterable column key, each value with its count among all rows. */
	readonly options: Readonly<Record<string, readonly ListOption[]>>;
};

export const first_page: ListQuery = {
	search: '',
	filters: {},
	sort: null,
	page: 0,
	page_size: default_page_size,
};
