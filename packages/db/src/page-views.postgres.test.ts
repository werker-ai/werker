import type { PageViewInput } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
	delete_old_page_views,
	insert_page_view,
	read_page_view_salt,
	read_visitor_analytics,
} from './page-views.ts';
import { pg_test, test_database } from './testing.ts';

const view = (
	change: Partial<PageViewInput> = {},
): PageViewInput => ({
	path: '/',
	referrer_host: null,
	signed_in: false,
	workspace_id: null,
	device: 'desktop',
	browser: 'Firefox',
	country: null,
	visitor_day: 'a'.repeat(64),
	...change,
});

pg_test(
	'page views are written and read only through functions, counted per day and pruned',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const workspace = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[workspace],
			);

			// One salt per UTC day, the same for every caller that day.
			const salt = await read_page_view_salt(db);

			expect(salt.salt).toMatch(/^[0-9a-f]{64}$/);
			expect(salt.day).toBe(new Date().toISOString().slice(0, 10));
			expect(await read_page_view_salt(db)).toEqual(salt);

			// A new day replaces it; the old one is gone.
			await owner.query(
				"UPDATE analytics.page_view_salt SET day = day - 1, salt = 'yesterday'",
			);
			const next = await read_page_view_salt(db);

			expect(next.salt).not.toBe('yesterday');
			expect(next.day).toBe(salt.day);
			expect(
				(
					await owner.query(
						'SELECT count(*)::int AS n FROM analytics.page_view_salt',
					)
				).rows[0],
			).toEqual({ n: 1 });

			const one = 'a'.repeat(64);
			const two = 'b'.repeat(64);

			await insert_page_view(db, view({ visitor_day: one }));
			await insert_page_view(
				db,
				view({
					path: '/runs/[id]',
					visitor_day: one,
					signed_in: true,
					workspace_id: workspace,
				}),
			);
			await insert_page_view(
				db,
				view({
					visitor_day: two,
					referrer_host: 'search.example',
					device: 'mobile',
					browser: 'Safari',
					country: 'DE',
				}),
			);

			// Rejected by the table's checks: a query string is not a path.
			await expect(
				insert_page_view(db, view({ path: 'runs?token=x' })),
			).rejects.toThrow(/check constraint/);

			// The app role cannot read, change or delete rows directly.
			await expect(
				db.query('SELECT * FROM analytics.page_views'),
			).rejects.toThrow(/permission denied/);
			await expect(
				db.query('SELECT * FROM analytics.page_view_salt'),
			).rejects.toThrow(/permission denied/);
			await expect(
				db.query('DELETE FROM analytics.page_views'),
			).rejects.toThrow(/permission denied/);

			const analytics = await read_visitor_analytics(db, 'UTC');

			expect(analytics.days).toHaveLength(30);
			expect(analytics.days.at(-1)).toEqual({
				date: new Date().toISOString().slice(0, 10),
				views: 3,
				visitors: 2,
			});
			expect(analytics.pages).toEqual([
				{ name: '/', views: 2, visitors: 2 },
				{ name: '/runs/[id]', views: 1, visitors: 1 },
			]);
			expect(analytics.referrers).toEqual([
				{ name: 'search.example', views: 1, visitors: 1 },
			]);
			expect(analytics.devices).toEqual([
				{ name: 'desktop', views: 2, visitors: 1 },
				{ name: 'mobile', views: 1, visitors: 1 },
			]);
			expect(analytics.browsers.map((row) => row.name)).toEqual([
				'Firefox',
				'Safari',
			]);
			expect(analytics.countries).toEqual([
				{ name: 'DE', views: 1, visitors: 1 },
			]);
			expect(analytics.signed_in).toEqual([
				{ name: 'anonymous', views: 2, visitors: 2 },
				{ name: 'signed_in', views: 1, visitors: 1 },
			]);

			// Older than 30 days: kept, but not shown; older than the
			// retention: deleted.
			await owner.query(
				`UPDATE analytics.page_views SET at = now() - interval '40 days'
				 WHERE path = '/runs/[id]'`,
			);
			await owner.query(
				`UPDATE analytics.page_views SET at = now() - interval '500 days'
				 WHERE device = 'mobile'`,
			);

			const later = await read_visitor_analytics(db, 'Europe/Berlin');

			expect(later.pages).toEqual([
				{ name: '/', views: 1, visitors: 1 },
			]);
			expect(later.referrers).toEqual([]);

			expect(await delete_old_page_views(db, 400)).toBe(1);
			expect(
				(
					await owner.query(
						'SELECT count(*)::int AS n FROM analytics.page_views',
					)
				).rows[0],
			).toEqual({ n: 2 });
		} finally {
			await drop();
		}
	},
	30_000,
);
