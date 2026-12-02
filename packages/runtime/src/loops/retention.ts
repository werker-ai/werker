import { delete_expired_records, type Db } from '@werkerai/db';

/** How often a worker deletes what is past the retention settings. */
const day_ms = 24 * 60 * 60_000;

const message_of = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

/**
 * Deletes what the retention settings say is expired and logs how many
 * rows went from each table. A failure is logged: the next day's round
 * tries again.
 */
export async function delete_expired(
	db: Db,
	remove = delete_expired_records,
) {
	try {
		const counts = await remove(db);

		console.log(
			`expired records deleted: ${counts.map((count) => `${count.table_name} ${count.deleted}`).join(', ') || 'none due'}`,
		);

		return true;
	} catch (cause) {
		console.error(
			`deleting expired records failed: ${message_of(cause)}`,
		);

		return false;
	}
}

/** Deletes expired records at start and then once a day; returns how to stop. */
export function start_retention(
	db: Db,
	remove = delete_expired_records,
) {
	const timer = setInterval(
		() => void delete_expired(db, remove),
		day_ms,
	);

	void delete_expired(db, remove);

	return () => clearInterval(timer);
}
