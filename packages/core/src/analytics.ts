import {
	insert_page_view,
	read_page_view_salt,
	read_visitor_analytics,
	type Db,
} from '@werkerai/db';
import type { PageViewInput } from '@werkerai/domain';
import { known_time_zone } from './runs/reads.ts';

/** Today's salt per database, kept until the UTC day changes. */
const salts = new WeakMap<
	Db,
	Promise<{ day: string; salt: string }>
>();

const utc_day = () => new Date().toISOString().slice(0, 10);

/**
 * Today's random salt for visitor hashes. The database makes a new one
 * each UTC day and overwrites the old, so every web process uses the
 * same salt on a day and none can recompute an earlier day's hashes.
 */
export async function page_view_salt(db: Db) {
	const cached = salts.get(db);

	if (cached) {
		const salt = await cached.catch(() => null);

		if (salt?.day === utc_day()) return salt.salt;
	}

	const fresh = read_page_view_salt(db);
	salts.set(db, fresh);

	return (await fresh).salt;
}

/** Records one page view of the site. Throws if it cannot be written. */
export function record_page_view(db: Db, view: PageViewInput) {
	return insert_page_view(db, view);
}

/**
 * What the site's visitors did over the last 30 days, with days in the
 * viewer's `time_zone`. The caller has checked the user is an instance
 * admin.
 */
export function get_visitor_analytics(db: Db, time_zone: string) {
	return read_visitor_analytics(db, known_time_zone(time_zone));
}
