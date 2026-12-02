import type { AuthPool } from '../client/client.ts';

/** Setup is closed once the instance has any user, including CLI users. */
export async function installation_has_users(pool: AuthPool) {
	const result = await pool.query<{ present: boolean }>(
		'SELECT EXISTS (SELECT 1 FROM auth."user") AS present',
	);

	return result.rows[0].present;
}

/** Serialize first-account setup across web processes, not just requests. */
export async function with_installation_lock<T>(
	pool: AuthPool,
	work: () => Promise<T>,
) {
	const client = await pool.connect();

	try {
		await client.query(
			"SELECT pg_advisory_lock(hashtext('werker-initial-setup'))",
		);

		return await work();
	} finally {
		try {
			await client.query(
				"SELECT pg_advisory_unlock(hashtext('werker-initial-setup'))",
			);
		} finally {
			client.release();
		}
	}
}
