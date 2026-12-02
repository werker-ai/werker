import { first_page, type ListQuery } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import type { Queryable } from './client/client.ts';
import { read_list_page, type ListSource } from './list-page.ts';

const source: ListSource = {
	select: 'r.id',
	from: 'runs r',
	where: 'r.archived_at IS NULL',
	search: ['r.instructions', 'r.status'],
	filters: { status: 'r.status' },
	sorts: { queued: 'r.queued_at' },
	order: 'r.queued_at DESC',
};

/** Answers the count, the rows and then each filter's values. */
function fake_client(total: number) {
	const query = vi
		.fn()
		.mockResolvedValueOnce({ rows: [{ all: 120, total }] })
		.mockResolvedValueOnce({ rows: [{ id: 'run' }] })
		.mockResolvedValue({ rows: [{ value: 'done', count: 3 }] });

	const client: Queryable = { query };

	return { client, query };
}

const ask = (change: Partial<ListQuery>): ListQuery => ({
	...first_page,
	...change,
});

test('words and chosen values go in as parameters, never into the SQL', async () => {
	const { client, query } = fake_client(7);

	const page = await read_list_page<{ id: string }>(
		client,
		source,
		ask({
			search: "  Weekly  100%_done'; DROP",
			filters: { status: ['failed'], constructor: ['x'] },
			sort: { key: 'queued', direction: 'ascending' },
		}),
	);

	const [count_sql, count_params] = query.mock.calls[0]!;
	const [rows_sql, rows_params] = query.mock.calls[1]!;

	expect(count_sql).not.toContain('DROP');
	expect(count_sql).not.toContain('failed');
	expect(count_params).toEqual([
		'%weekly%',
		"%100\\%\\_done';%",
		'%drop%',
		['failed'],
	]);
	expect(rows_sql).toContain(
		'ORDER BY r.queued_at ASC NULLS LAST, r.queued_at DESC',
	);
	expect(rows_params.slice(-2)).toEqual([50, 0]);
	expect(page).toEqual({
		rows: [{ id: 'run' }],
		page: 0,
		total: 7,
		all: 120,
		options: { status: [{ value: 'done', count: 3 }] },
	});
});

test('a sort the list does not have keeps its own order', async () => {
	const { client, query } = fake_client(7);

	await read_list_page(
		client,
		source,
		ask({ sort: { key: 'toString', direction: 'descending' } }),
	);
	expect(query.mock.calls[1]![0]).toContain(
		'ORDER BY r.queued_at DESC\n',
	);
});

test('a page past the end becomes the last page', async () => {
	const { client, query } = fake_client(101);

	const page = await read_list_page(
		client,
		source,
		ask({ page: 40, page_size: 25 }),
	);

	expect(page.page).toBe(4);
	expect(query.mock.calls[1]![1].slice(-2)).toEqual([25, 100]);
});
