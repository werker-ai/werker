import type { Db } from '../client/client.ts';

/** Channel notified with a workspace ID when its models should be checked. */
export const models_check_channel = 'models_check';

/** A connection with its sealed key, for asking its provider. */
export type ModelCheckConnection = {
	id: string;
	revision: number;
	adapter: string;
	base_url: string | null;
	secret_id: string | null;
	sealed: string | null;
};

/** A connection's last model check, and the models it found. */
export type ConnectionModels = {
	id: string;
	adapter: string;
	created_at: string;
	models_checked_at: string | null;
	models_check_error: string | null;
	/** Empty until a check works. */
	model_ids: string[];
};

/** Workspaces with at least one connection (the periodic check). */
export async function connection_workspaces(db: Db) {
	const { rows } = await db.query<{ workspace_id: string }>(
		'SELECT workspace_id FROM connection_workspaces()',
	);

	return rows.map((row) => row.workspace_id);
}

/** Asks workers to check a workspace's models now. */
export async function request_models_check(
	db: Db,
	workspace_id: string,
) {
	await db.query('SELECT pg_notify($1, $2)', [
		models_check_channel,
		workspace_id,
	]);
}

/** The workspace's connections with their sealed keys, oldest first. */
export function list_model_check_connections(
	db: Db,
	workspace_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ModelCheckConnection>(
			`SELECT c.id, c.revision, c.adapter, c.base_url, c.secret_id, s.sealed
			 FROM connections c
			 LEFT JOIN secrets s ON s.id = c.secret_id
			 WHERE c.deleted_at IS NULL
			 ORDER BY c.created_at`,
		);

		return rows;
	});
}

/**
 * Records a connection's check: the models its key can use, or why the
 * check failed (keeping the models from the last check that worked).
 */
export function save_connection_models(
	db: Db,
	workspace_id: string,
	connection_id: string,
	result: { model_ids: readonly string[] } | { error: string },
	expected_revision?: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
		// A check started before replacement/removal must not restore old
		// availability. Lock before touching model rows to serialize updates.
		const { rowCount: row_count } = await client.query(
			`SELECT id FROM connections WHERE id = $1 AND deleted_at IS NULL
			 AND ($2::integer IS NULL OR revision = $2) FOR UPDATE`,
			[connection_id, expected_revision ?? null],
		);

		if (!row_count) return;

		if ('error' in result) {
			await client.query(
				`UPDATE connections
				 SET models_checked_at = now(), models_check_error = $2
				 WHERE id = $1`,
				[connection_id, result.error],
			);

			return;
		}

		await client.query(
			'DELETE FROM connection_models WHERE connection_id = $1',
			[connection_id],
		);
		await client.query(
			`INSERT INTO connection_models (connection_id, workspace_id, model_id)
			 SELECT $1, $2, unnest($3::text[])`,
			[connection_id, workspace_id, [...new Set(result.model_ids)]],
		);
		await client.query(
			`UPDATE connections
			 SET models_checked_at = now(), models_check_error = NULL
			 WHERE id = $1`,
			[connection_id],
		);
	});
}

/** The workspace's connections, oldest first, with their checked models. */
export function list_connection_models(db: Db, workspace_id: string) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ConnectionModels>(
			`SELECT c.id, c.adapter, c.created_at::text,
			        c.models_checked_at::text, c.models_check_error,
			        coalesce(array_agg(m.model_id ORDER BY m.model_id)
			                 FILTER (WHERE m.model_id IS NOT NULL),
			                 '{}') AS model_ids
			 FROM connections c
			 LEFT JOIN connection_models m ON m.connection_id = c.id
			 WHERE c.deleted_at IS NULL
			 GROUP BY c.id ORDER BY c.created_at`,
		);

		return rows;
	});
}

/** The workspace's allowed models; empty when every model is allowed. */
export function list_allowed_models(db: Db, workspace_id: string) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ model_id: string }>(
			'SELECT model_id FROM workspace_models ORDER BY model_id',
		);

		return rows.map((row) => row.model_id);
	});
}

/** Replaces the workspace's allowed models; empty allows every model. */
export function replace_allowed_models(
	db: Db,
	workspace_id: string,
	model_ids: readonly string[],
) {
	return db.with_workspace(workspace_id, async (client) => {
		await client.query('DELETE FROM workspace_models');

		if (!model_ids.length) return;
		await client.query(
			`INSERT INTO workspace_models (workspace_id, model_id)
			 SELECT $1, unnest($2::text[])`,
			[workspace_id, [...new Set(model_ids)]],
		);
	});
}
