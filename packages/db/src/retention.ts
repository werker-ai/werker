import type {
	ExpiredRecordsCount,
	RetentionSettings,
} from '@werkerai/domain';
import type { Db } from './client/client.ts';

/** How long the instance keeps what grows with use. */
export async function read_retention_settings(db: Db) {
	const { rows } = await db.query<RetentionSettings>(
		`SELECT keep_run_detail_days, keep_audit_days, keep_ended_items_days
		 FROM instance_settings`,
	);

	if (!rows[0]) throw new Error('instance_settings has no row');

	return rows[0];
}

/**
 * Changes the retention settings (the web app checks the user is an
 * instance admin first). Keys left out keep their value; null keeps
 * for ever.
 */
export async function update_retention_settings(
	db: Db,
	change: Partial<RetentionSettings>,
) {
	await db.query('SELECT update_retention_settings($1)', [change]);
}

/**
 * Deletes what is older than the retention settings and returns how
 * many rows of each table went.
 */
export async function delete_expired_records(
	db: Db,
): Promise<ExpiredRecordsCount[]> {
	const { rows } = await db.query<ExpiredRecordsCount>(
		'SELECT table_name, deleted FROM delete_expired_records()',
	);

	return rows;
}
