import {
	service_adapters,
	type CapabilityBinding,
	type ConnectionCheck,
	type ConnectionConfig,
	type ConnectionSummary,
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
		name?: string;
		base_url?: string | null;
		config?: ConnectionConfig;
		checked?: boolean;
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
			`INSERT INTO connections (tenant_id, adapter, base_url, secret_id, name, config, checked_at)
			 VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN now() END) RETURNING id`,
			[
				tenant_id,
				connection.adapter,
				connection.base_url ?? null,
				connection.secret?.id ?? null,
				connection.name ?? connection.adapter,
				JSON.stringify(connection.config ?? {}),
				connection.checked ?? false,
			],
		);

		return rows[0]!.id;
	});
}

/** Sealed credentials are only consumed by trusted server/worker code. */
export type ServiceConnection = {
	id: string;
	adapter: string;
	name: string;
	base_url: string | null;
	config: ConnectionConfig;
	secret_id: string | null;
	sealed: string | null;
};

export type ManagedConnection = ServiceConnection & {
	/** Prevent a slow check from overwriting a concurrent reconnect. */
	revision: number;
};

export function read_connection(
	db: Db,
	tenant_id: string,
	id: string,
): Promise<ManagedConnection | undefined> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<ManagedConnection>(
			`SELECT c.id, c.adapter, coalesce(c.name, c.adapter) AS name,
			        c.base_url, c.config, c.secret_id, s.sealed, c.revision
			 FROM connections c LEFT JOIN secrets s ON s.id = c.secret_id
			 WHERE c.id = $1 AND c.deleted_at IS NULL`,
			[id],
		);

		return rows[0];
	});
}

export function list_service_connections(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<ServiceConnection>(
			`SELECT c.id, c.adapter, coalesce(c.name, c.adapter) AS name,
			        c.base_url, c.config, c.secret_id, s.sealed
			 FROM connections c LEFT JOIN secrets s ON s.id = c.secret_id
			 WHERE c.adapter = ANY($1) AND c.deleted_at IS NULL
			 ORDER BY c.created_at`,
			[[...service_adapters]],
		);

		return rows;
	});
}

/** Replace only the snapshot that was checked; never store plaintext. */
export function update_connection(
	db: Db,
	tenant_id: string,
	id: string,
	revision: number,
	connection: {
		name: string;
		base_url: string | null;
		config: ConnectionConfig;
		/** Undefined retains the current secret; null removes it. */
		secret: { id: string; sealed: string } | null | undefined;
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{ secret_id: string | null }>(
			`SELECT secret_id FROM connections
			 WHERE id = $1 AND revision = $2 AND deleted_at IS NULL FOR UPDATE`,
			[id, revision],
		);

		const current = rows[0];

		if (!current)
			throw new TypeError(
				'Connection changed or was removed. Reload and try again.',
			);

		if (connection.secret) {
			await client.query(
				'INSERT INTO secrets (id, tenant_id, sealed) VALUES ($1, $2, $3)',
				[connection.secret.id, tenant_id, connection.secret.sealed],
			);
		}

		const secret_id =
			connection.secret === undefined
				? current.secret_id
				: (connection.secret?.id ?? null);

		await client.query(
			`UPDATE connections SET name = $2, base_url = $3, config = $4,
			 secret_id = $5, checked_at = now(), check_error = NULL,
			 models_checked_at = NULL, models_check_error = NULL, revision = revision + 1
			 WHERE id = $1`,
			[
				id,
				connection.name,
				connection.base_url,
				JSON.stringify(connection.config),
				secret_id,
			],
		);
		await client.query(
			'DELETE FROM connection_models WHERE connection_id = $1',
			[id],
		);

		if (current.secret_id && current.secret_id !== secret_id) {
			await client.query(
				`DELETE FROM secrets WHERE id = $1
				 AND NOT EXISTS (SELECT 1 FROM connections WHERE secret_id = $1)`,
				[current.secret_id],
			);
		}

		await client.query("SELECT pg_notify('models_check', $1)", [
			tenant_id,
		]);

		return id;
	});
}

/** Disconnect without deleting the connection row referenced by run history. */
export function remove_connection(
	db: Db,
	tenant_id: string,
	id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		// Run activation takes the same tenant lock (see the schema trigger).
		await client.query(
			"SELECT pg_advisory_xact_lock(hashtextextended('connection-management:' || $1, 0))",
			[tenant_id],
		);

		const { rows } = await client.query<{ secret_id: string | null }>(
			`SELECT secret_id FROM connections
			 WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
			[id],
		);

		const connection = rows[0];

		if (!connection) throw new TypeError('Unknown connection.');

		const active = await client.query<{ id: string }>(
			`SELECT r.id FROM runs r
			 WHERE r.status IN ('queued', 'running', 'needs_input')
			 AND (r.connection_id = $1
			      OR EXISTS (SELECT 1 FROM capability_bindings WHERE connection_id = $1)
			      OR EXISTS (SELECT 1 FROM factory_asks a WHERE a.run_id = r.id
			        AND (a.targets @> jsonb_build_array(jsonb_build_object('connection_id', $1::text))
			          OR a.listeners @> jsonb_build_array(jsonb_build_object('connection_id', $1::text)))))
			 LIMIT 1`,
			[id],
		);

		if (active.rows.length)
			throw new TypeError(
				'Stop active runs before disconnecting this connection.',
			);

		await client.query(
			'DELETE FROM capability_bindings WHERE connection_id = $1',
			[id],
		);
		await client.query(
			'DELETE FROM connection_models WHERE connection_id = $1',
			[id],
		);
		await client.query(
			`UPDATE connections SET deleted_at = now(), secret_id = NULL,
			 revision = revision + 1, check_error = NULL WHERE id = $1`,
			[id],
		);

		if (connection.secret_id) {
			await client.query(
				`DELETE FROM secrets WHERE id = $1
				 AND NOT EXISTS (SELECT 1 FROM connections WHERE secret_id = $1)`,
				[connection.secret_id],
			);
		}
	});
}

/** A check of an old credential must not change a newer one's status. */
export function save_connection_check(
	db: Db,
	tenant_id: string,
	id: string,
	revision: number,
	result: ConnectionCheck,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rowCount: row_count } = await client.query(
			`UPDATE connections SET checked_at = now(), check_error = $3
			 WHERE id = $1 AND revision = $2 AND deleted_at IS NULL`,
			[id, revision, result.ok ? null : result.message],
		);

		if (!row_count)
			throw new TypeError(
				'Connection changed or was removed. Reload and try again.',
			);
	});
}

/** Channel notified with `tenant_id:connection_id` to ask for a check. */
export const connection_check_channel = 'connection_check';

/**
 * Asks workers to check a connection with its stored credential. The
 * web app cannot: only a worker can open the credential.
 */
export async function request_connection_check(
	db: Db,
	tenant_id: string,
	id: string,
) {
	await db.query('SELECT pg_notify($1, $2)', [
		connection_check_channel,
		`${tenant_id}:${id}`,
	]);
}

/** A connection's last check; `checked_at` changes with every check. */
export type ConnectionCheckStatus = {
	revision: number;
	checked_at: string | null;
	check_error: string | null;
};

export function read_connection_check(
	db: Db,
	tenant_id: string,
	id: string,
): Promise<ConnectionCheckStatus | undefined> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<ConnectionCheckStatus>(
			`SELECT revision, checked_at::text AS checked_at, check_error
			 FROM connections WHERE id = $1 AND deleted_at IS NULL`,
			[id],
		);

		return rows[0];
	});
}

/** The tenant's connections, oldest first. */
export function list_connections(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			id: string;
			adapter: string;
		}>(
			'SELECT id, adapter FROM connections WHERE deleted_at IS NULL ORDER BY created_at',
		);

		return rows;
	});
}

/** Serves a capability through a connection; replaces an earlier binding. */
export function upsert_capability_binding(
	db: Db,
	tenant_id: string,
	binding: CapabilityBinding,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rowCount: row_count } = await client.query(
			'SELECT id FROM connections WHERE id = $1 AND deleted_at IS NULL FOR SHARE',
			[binding.connection_id],
		);

		if (!row_count) throw new TypeError('Unknown connection.');

		return client.query(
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
		);
	});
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
			 WHERE c.deleted_at IS NULL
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
			        coalesce(c.name, c.adapter) AS name, c.config,
			        c.checked_at::text, c.check_error,
			        coalesce(array_agg(b.name || '@' || b.version
			                 ORDER BY b.name) FILTER (WHERE b.name IS NOT NULL),
			                 '{}') || CASE c.adapter
			          WHEN 'github' THEN ARRAY['connections_list@1', 'connection_request@1', 'github_git@1']
			          WHEN 'http' THEN ARRAY['connections_list@1', 'connection_request@1']
			          WHEN 'mcp' THEN ARRAY['connections_list@1', 'mcp_list_tools@1', 'mcp_call_tool@1']
			          ELSE ARRAY[]::text[] END AS capabilities
			 FROM connections c
			 LEFT JOIN capability_bindings b ON b.connection_id = c.id
			 WHERE c.deleted_at IS NULL
			 GROUP BY c.id ORDER BY c.created_at`,
		);

		return rows;
	});
}
