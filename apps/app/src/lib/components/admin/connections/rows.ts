import { date_and_time } from '#lib/observability/format.js';
/**
 * The connections list without the page: each connection's status and
 * summary text, the rows the list shows, and the search and filters
 * over them.
 */

import {
	service_categories,
	service_for,
	service_text,
	type ServiceEntry,
} from '#lib/connections/catalog.js';
import { connection_copy } from '#lib/messaging.js';
import type { ConnectionSummary } from '@werkerai/domain';

/** A connection with its catalogue entry and the text it filters by. */
export type ConnectionRow = {
	readonly connection: ConnectionSummary;
	readonly entry: ServiceEntry;
	readonly category: string;
	readonly status: string;
};

/** A filter value some connection has, with how many have it. */
export type FilterOption = {
	readonly value: string;
	readonly count: number;
};

/** What the search box and the two filters hold. */
export type RowFilters = {
	readonly query: string;
	readonly categories: readonly string[];
	readonly statuses: readonly string[];
};

type CheckState = Pick<
	ConnectionSummary,
	'check_error' | 'checked_at'
>;

export function connection_status(connection: CheckState): string {
	if (connection.check_error) return connection_copy.failed;

	if (connection.checked_at) return connection_copy.connected;

	return connection_copy.unchecked;
}

export function status_variant(
	connection: CheckState,
): 'destructive' | 'secondary' | 'outline' {
	if (connection.check_error) return 'destructive';

	if (connection.checked_at) return 'secondary';

	return 'outline';
}

export function connection_rows(
	connections: readonly ConnectionSummary[],
	catalog: readonly ServiceEntry[],
): ConnectionRow[] {
	return connections.map((connection) => {
		const entry = service_for(connection, catalog);

		return {
			connection,
			entry,
			category: connection_copy.categories[entry.category],
			status: connection_status(connection),
		};
	});
}

const query_words = (query: string) =>
	query.toLowerCase().split(/\s+/).filter(Boolean);

/** Whether a search or a filter is narrowing the list. */
export function is_filtered(filters: RowFilters): boolean {
	return (
		query_words(filters.query).length > 0 ||
		filters.categories.length > 0 ||
		filters.statuses.length > 0
	);
}

/**
 * The rows in a chosen category and status (any, when none is chosen)
 * whose text has every word of the search.
 */
export function filter_rows(
	rows: readonly ConnectionRow[],
	filters: RowFilters,
): ConnectionRow[] {
	const words = query_words(filters.query);
	const { categories, statuses } = filters;

	return rows.filter((row) => {
		const text = service_text(row.entry);

		const haystack = [
			row.connection.name,
			row.connection.base_url ?? '',
			text.name,
			text.description,
			row.category,
			row.status,
		]
			.join(' ')
			.toLowerCase();

		return (
			(categories.length === 0 ||
				categories.includes(row.category)) &&
			(statuses.length === 0 || statuses.includes(row.status)) &&
			words.every((word) => haystack.includes(word))
		);
	});
}

/** Each value some connection has, in the given order, with its count. */
function options(
	values: readonly string[],
	order: readonly string[],
): FilterOption[] {
	return order.flatMap((value) => {
		const count = values.filter((other) => other === value).length;

		return count > 0 ? [{ value, count }] : [];
	});
}

export function category_options(
	rows: readonly ConnectionRow[],
): FilterOption[] {
	return options(
		rows.map((row) => row.category),
		service_categories.map(
			(name) => connection_copy.categories[name],
		),
	);
}

export function status_options(
	rows: readonly ConnectionRow[],
): FilterOption[] {
	return options(
		rows.map((row) => row.status),
		[
			connection_copy.failed,
			connection_copy.unchecked,
			connection_copy.connected,
		],
	);
}

/** How many connections each catalogue entry has, by entry ID. */
export function connected_counts(
	rows: readonly ConnectionRow[],
): Record<string, number> {
	return rows.reduce<Record<string, number>>((counts, row) => {
		counts[row.entry.id] = (counts[row.entry.id] ?? 0) + 1;

		return counts;
	}, {});
}

/** The service, what the connection reaches and when it was last tested. */
export function connection_summary(
	connection: ConnectionSummary,
	entry: ServiceEntry,
): string {
	const name = service_text(entry).name;
	const repositories = connection.config.repositories ?? [];
	let scope: string | null = null;

	if (connection.config.app) {
		scope = connection_copy.app_repositories;
	} else if (entry.adapter === 'github') {
		scope = repositories.length
			? connection_copy.repository_count(repositories.length)
			: connection_copy.all_repositories;
	} else if (!entry.preset && connection.base_url) {
		scope = connection.base_url;
	}

	return [
		name === connection.name ? null : name,
		scope,
		connection.checked_at
			? `${connection_copy.checked} ${date_and_time(connection.checked_at)}`
			: null,
	]
		.filter(Boolean)
		.join(' · ');
}
