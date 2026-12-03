import {
	update_retention_settings as db_update_retention_settings,
	read_retention_settings,
	type Db,
} from '@werkerai/db';
import type { RetentionSettings } from '@werkerai/domain';
import { valid_retention_days } from '@werkerai/rules';

/** How long the instance keeps what grows with use. */
export function get_retention_settings(db: Db) {
	return read_retention_settings(db);
}

/**
 * Changes how long the instance keeps what grows with use. The caller
 * has checked that the user is an instance admin. Throws a TypeError
 * for a value that is not a whole number of days (null keeps for ever).
 */
export function update_retention_settings(
	db: Db,
	change: Partial<RetentionSettings>,
) {
	for (const [key, days] of Object.entries(change))
		if (days !== undefined && !valid_retention_days(days))
			throw new TypeError(
				`${key} must be a whole number of days, or empty to keep for ever.`,
			);

	return db_update_retention_settings(db, change);
}
