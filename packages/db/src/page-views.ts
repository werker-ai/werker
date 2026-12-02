import type {
	PageViewInput,
	VisitorAnalytics,
} from '@werkerai/domain';
import type { Db } from './client/client.ts';

/**
 * Today's salt for visitor hashes (UTC), and its day as `YYYY-MM-DD`.
 * The database replaces it on the first call of each UTC day.
 */
export async function read_page_view_salt(db: Db) {
	const { rows } = await db.query<{ day: string; salt: string }>(
		`SELECT to_char(day, 'YYYY-MM-DD') AS day, salt
		 FROM page_view_salt()`,
	);

	const row = rows[0];

	if (!row) throw new Error('No page view salt was returned.');

	return row;
}

/** Adds one page view. Page views belong to the instance, not a workspace. */
export async function insert_page_view(db: Db, view: PageViewInput) {
	await db.query('SELECT record_page_view($1)', [view]);
}

/**
 * Page views over the last 30 days with days in `time_zone` (one
 * Postgres knows). The caller has checked the user is an instance admin.
 */
export async function read_visitor_analytics(
	db: Db,
	time_zone: string,
): Promise<VisitorAnalytics> {
	const { rows } = await db.query<{ overview: VisitorAnalytics }>(
		'SELECT page_view_overview($1) AS overview',
		[time_zone],
	);

	const overview = rows[0]?.overview;

	if (!overview)
		throw new Error('No visitor analytics were returned.');

	return overview;
}

/** Deletes page views older than `keep_days` days; returns how many. */
export async function delete_old_page_views(db: Db, keep_days = 400) {
	const { rows } = await db.query<{ deleted: number }>(
		'SELECT delete_old_page_views($1) AS deleted',
		[keep_days],
	);

	return rows[0]?.deleted ?? 0;
}
