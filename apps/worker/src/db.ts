import pg from 'pg';

const port = process.env.POSTGRES_PORT ?? '54329';

// Local development defaults; not secrets.
export const OWNER_URL =
	process.env.WERKER_OWNER_DATABASE_URL ??
	`postgres://werker:werker@127.0.0.1:${port}/werker`;
export const APP_URL =
	process.env.WERKER_DATABASE_URL ??
	`postgres://werker_app:werker_app@127.0.0.1:${port}/werker`;

export function create_pool(url: string) {
	return new pg.Pool({ connectionString: url, max: 5 });
}

/** Runs `fn` in a transaction scoped to one tenant by row-level security. */
export async function with_tenant<T>(
	pool: pg.Pool,
	tenant_id: string,
	fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
	const client = await pool.connect();
	try {
		await client.query('BEGIN');
		await client.query(
			`SELECT set_config('app.tenant_id', $1, true)`,
			[tenant_id],
		);
		const result = await fn(client);
		await client.query('COMMIT');
		return result;
	} catch (error) {
		await client.query('ROLLBACK').catch(() => {});
		throw error;
	} finally {
		client.release();
	}
}
