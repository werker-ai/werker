import type { Db } from './client.ts';

/**
 * Stores an encrypted secret and the connection that uses it, in one
 * transaction scoped to the tenant. `sealed` is already encrypted; the
 * database never receives the plaintext.
 */
export function insert_connection(
	db: Db,
	tenant_id: string,
	connection: {
		adapter: string;
		base_url?: string | null;
		secret: { id: string; sealed: string };
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			'INSERT INTO secrets (id, tenant_id, sealed) VALUES ($1, $2, $3)',
			[connection.secret.id, tenant_id, connection.secret.sealed],
		);
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO connections (tenant_id, adapter, base_url, secret_id)
			 VALUES ($1, $2, $3, $4) RETURNING id`,
			[
				tenant_id,
				connection.adapter,
				connection.base_url ?? null,
				connection.secret.id,
			],
		);
		return rows[0]!.id;
	});
}
