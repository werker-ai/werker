import {
	default_page_size,
	list_page_sizes,
	type ListOption,
	type ListPage,
	type ListQuery,
} from '@werkerai/domain';
import type { Queryable } from './client/client.ts';

/**
 * A list as SQL. Every expression is written here in the package, never
 * taken from a request: a query only chooses among the keys of
 * `filters` and `sorts`, and its words and values go in as parameters.
 */
export type ListSource = {
	select: string;
	from: string;
	/** A condition every row meets, such as not archived. */
	where?: string;
	/** Values for `$1…` in `from` and `where`. */
	params?: readonly unknown[];
	/** Text expressions the search words are looked for in. */
	search: readonly string[];
	/** Per column key, the expression its chosen values are compared to. */
	filters?: Readonly<Record<string, string>>;
	/** Per column key, the expression it sorts by. */
	sorts?: Readonly<Record<string, string>>;
	/** The list's own order, and the tie-break under a sort. */
	order: string;
};

const most_words = 10;
const largest_page = list_page_sizes.at(-1) ?? default_page_size;

const like = (word: string) =>
	`%${word.replaceAll(/[\\%_]/g, (character) => `\\${character}`)}%`;

const whole = (value: number, fallback: number) =>
	Number.isFinite(value) ? Math.trunc(value) : fallback;

/**
 * One page of a list, searched, filtered and sorted in the database, so
 * a search finds rows on any page. A page past the end becomes the last
 * page.
 */
export async function read_list_page<Row>(
	client: Queryable,
	source: ListSource,
	query: ListQuery,
): Promise<ListPage<Row>> {
	const base = source.where ?? 'true';
	const params = [...(source.params ?? [])];

	const param = (value: string | number | string[]) => {
		params.push(value);

		return `$${params.length}`;
	};

	const words = query.search
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, most_words);

	const haystack = `lower(concat_ws(' ', ${source.search.join(', ')}))`;

	const conditions = [
		...words.map((word) => `${haystack} LIKE ${param(like(word))}`),
		...Object.entries(source.filters ?? {}).flatMap(
			([key, expression]) => {
				const chosen = Object.hasOwn(query.filters, key)
					? (query.filters[key] ?? [])
					: [];

				return chosen.length
					? [
							`(${expression})::text = ANY(${param([...chosen])}::text[])`,
						]
					: [];
			},
		),
	];

	const matching = conditions.length
		? conditions.join(' AND ')
		: 'true';

	const counted = await client.query<{ all: number; total: number }>(
		`SELECT count(*)::int AS all,
		        (count(*) FILTER (WHERE ${matching}))::int AS total
		 FROM ${source.from} WHERE ${base}`,
		// A copy: the page's limit and offset are added after this.
		[...params],
	);

	const { all, total } = counted.rows[0] ?? { all: 0, total: 0 };

	const page_size = Math.min(
		Math.max(whole(query.page_size, default_page_size), 1),
		largest_page,
	);

	const last_page = Math.max(Math.ceil(total / page_size) - 1, 0);
	const page = Math.min(Math.max(whole(query.page, 0), 0), last_page);

	const sort =
		query.sort &&
		source.sorts &&
		Object.hasOwn(source.sorts, query.sort.key)
			? `${source.sorts[query.sort.key]} ${
					query.sort.direction === 'descending' ? 'DESC' : 'ASC'
				} NULLS LAST, `
			: '';

	const { rows } = await client.query(
		`SELECT ${source.select}
		 FROM ${source.from} WHERE ${base} AND ${matching}
		 ORDER BY ${sort}${source.order}
		 LIMIT ${param(page_size)} OFFSET ${param(page * page_size)}`,
		params,
	);

	const options: Record<string, ListOption[]> = {};

	for (const [key, expression] of Object.entries(
		source.filters ?? {},
	)) {
		const counts = await client.query<ListOption>(
			`SELECT (${expression})::text AS value, count(*)::int AS count
			 FROM ${source.from} WHERE ${base} AND (${expression}) IS NOT NULL
			 GROUP BY 1 ORDER BY 1`,
			[...(source.params ?? [])],
		);

		options[key] = counts.rows;
	}

	// SAFETY: `select` names the columns of Row; pg returns untyped rows.
	return { rows: rows as Row[], page, total, all, options };
}
