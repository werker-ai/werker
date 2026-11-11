import type {
	CapabilityBinding,
	ConnectionSummary,
} from '@werkerai/domain';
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
		/** Null for a connection that needs no key. */
		secret: { id: string; sealed: string } | null;
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		if (connection.secret) {
			await client.query(
				'INSERT INTO secrets (id, tenant_id, sealed) VALUES ($1, $2, $3)',
				[connection.secret.id, tenant_id, connection.secret.sealed],
			);
		}

		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO connections (tenant_id, adapter, base_url, secret_id)
			 VALUES ($1, $2, $3, $4) RETURNING id`,
			[
				tenant_id,
				connection.adapter,
				connection.base_url ?? null,
				connection.secret?.id ?? null,
			],
		);

		return rows[0]!.id;
	});
}

/** The tenant's connections, oldest first. */
export function list_connections(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			id: string;
			adapter: string;
		}>('SELECT id, adapter FROM connections ORDER BY created_at');

		return rows;
	});
}

/** Serves a capability through a connection; replaces an earlier binding. */
export function upsert_capability_binding(
	db: Db,
	tenant_id: string,
	binding: CapabilityBinding,
) {
	return db.with_tenant(tenant_id, (client) =>
		client.query(
			`INSERT INTO capability_bindings
			   (tenant_id, name, version, connection_id, model_id)
			 VALUES ($1, $2, $3, $4, $5)
			 ON CONFLICT (tenant_id, name, version)
			 DO UPDATE SET connection_id = $4, model_id = $5`,
			[
				tenant_id,
				binding.name,
				binding.version,
				binding.connection_id,
				binding.model_id ?? null,
			],
		),
	);
}

/** A tenant's bindings, with each connection and its sealed key. */
export type BoundConnection = CapabilityBinding & {
	adapter: string;
	base_url: string | null;
	secret_id: string | null;
	sealed: string | null;
};

export function list_capability_bindings(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<BoundConnection>(
			`SELECT b.name, b.version, b.connection_id, b.model_id,
			        c.adapter, c.base_url, c.secret_id, s.sealed
			 FROM capability_bindings b
			 JOIN connections c ON c.id = b.connection_id
			 LEFT JOIN secrets s ON s.id = c.secret_id
			 ORDER BY b.name, b.version`,
		);

		return rows.map((row) => ({
			...row,
			model_id: row.model_id ?? undefined,
		}));
	});
}

/** The tenant's connections for display, with what each serves. */
export function list_connection_summaries(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<ConnectionSummary>(
			`SELECT c.id, c.adapter, c.base_url, c.created_at::text,
			        coalesce(array_agg(b.name || '@' || b.version
			                 ORDER BY b.name) FILTER (WHERE b.name IS NOT NULL),
			                 '{}') AS capabilities
			 FROM connections c
			 LEFT JOIN capability_bindings b ON b.connection_id = c.id
			 GROUP BY c.id ORDER BY c.created_at`,
		);

		return rows;
	});
}
