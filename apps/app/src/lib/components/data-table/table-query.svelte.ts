import {
	first_page,
	type ListOption,
	type ListQuery,
} from '@werkerai/domain';
import { filter_rows, search_rows } from './filter.js';
import { sort_rows } from './sort.js';
import type { Column } from './types.js';

/**
 * A list paged by the server: the query the page holds, what the
 * server found for it, and how the table asks for another.
 */
export type RemoteList = {
	query: ListQuery;
	/** The page `rows` is, which may be earlier than the one asked for. */
	page: number;
	/** Rows matching the search and filters, on every page. */
	total: number;
	/** Every row, whatever the search and filters. */
	all: number;
	/** Per filterable column key, the values to offer. */
	options: Readonly<Record<string, readonly ListOption[]>>;
	onquery: (query: ListQuery) => void;
};

/** What the table was given, read again whenever it changes. */
type Given<Row> = {
	rows: Row[];
	columns: Column<Row>[];
	remote?: RemoteList;
	/** Filters chosen to start with, when the table holds the query. */
	filters?: ListQuery['filters'];
};

/**
 * A table's search, filters, order and page, and the rows they leave
 * to show. With `remote` the page holds the query and the rows are
 * already the ones to show; without it the table holds the query and
 * works on the rows it was given.
 */
export class TableQuery<Row> {
	#given: () => Given<Row>;

	// Unsorted keeps the order rows arrive in: newest first, or best
	// match.
	#local = $state<ListQuery>(first_page);

	// What is typed. A list paged by the server is asked once typing
	// pauses, not on every key.
	search = $state('');
	#typing: ReturnType<typeof setTimeout> | undefined;

	constructor(given: () => Given<Row>) {
		this.#given = given;
		this.#local = { ...first_page, filters: given().filters ?? {} };
	}

	query = $derived.by(
		() => this.#given().remote?.query ?? this.#local,
	);

	change = (patch: Partial<ListQuery>) => {
		const { remote } = this.#given();
		const next = { ...this.query, ...patch };

		if (remote) remote.onquery(next);
		else this.#local = next;
	};

	type = (term: string) => {
		this.search = term;
		clearTimeout(this.#typing);

		if (this.#given().remote)
			this.#typing = setTimeout(
				() => this.change({ search: term.trim(), page: 0 }),
				250,
			);
		else this.change({ search: term, page: 0 });
	};

	/** Empties the search and every filter. */
	clear = () => {
		this.search = '';
		clearTimeout(this.#typing);
		this.change({ search: '', filters: {}, page: 0 });
	};

	#filtered = $derived.by(() => {
		const { rows, columns, remote } = this.#given();

		return remote
			? rows
			: search_rows(
					filter_rows(rows, columns, this.query.filters),
					columns,
					this.query.search,
				);
	});

	total = $derived.by(
		() => this.#given().remote?.total ?? this.#filtered.length,
	);

	all = $derived.by(
		() => this.#given().remote?.all ?? this.#given().rows.length,
	);

	filtering = $derived(
		this.search.trim() !== '' ||
			Object.values(this.query.filters).some(
				(chosen) => chosen.length,
			),
	);

	last_page = $derived(
		Math.max(Math.ceil(this.total / this.query.page_size) - 1, 0),
	);

	// Never past the end: rows can go while a later page is shown.
	page = $derived.by(() =>
		Math.min(
			this.#given().remote?.page ?? this.query.page,
			this.last_page,
		),
	);

	shown = $derived.by(() => {
		const { rows, columns, remote } = this.#given();
		const { sort, page_size } = this.query;

		return remote
			? rows
			: sort_rows(
					this.#filtered,
					columns.find((column) => column.key === sort?.key),
					sort?.direction ?? 'ascending',
				).slice(this.page * page_size, (this.page + 1) * page_size);
	});

	// Ascending, then descending, then back to arrival order.
	toggle = (column: Column<Row>) => {
		const sort = this.query.sort;

		if (sort?.key !== column.key)
			this.change({
				page: 0,
				sort: { key: column.key, direction: 'ascending' },
			});
		else if (sort.direction === 'ascending')
			this.change({
				page: 0,
				sort: { key: column.key, direction: 'descending' },
			});
		else this.change({ page: 0, sort: null });
	};
}
