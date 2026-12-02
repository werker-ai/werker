import type { Db } from '../client/client.ts';
import {
	list_model_check_connections,
	type ModelCheckConnection,
} from './models.ts';

/**
 * The model the workspace plans described work with; null when the model
 * the work was described with plans it too.
 */
export function get_planning_model(
	db: Db,
	workspace_id: string,
): Promise<string | null> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			planning_model_id: string | null;
		}>('SELECT planning_model_id FROM workspace_settings');

		return rows[0]?.planning_model_id ?? null;
	});
}

/** Sets the workspace's planning model; null goes back to the run's own. */
export function set_planning_model(
	db: Db,
	workspace_id: string,
	model_id: string | null,
) {
	return db.with_workspace(workspace_id, async (client) => {
		await client.query(
			`INSERT INTO workspace_settings (workspace_id, planning_model_id)
			 VALUES ($1, $2)
			 ON CONFLICT (workspace_id)
			 DO UPDATE SET planning_model_id = EXCLUDED.planning_model_id`,
			[workspace_id, model_id],
		);
	});
}

/** One of the workspace's connections with its sealed key, or undefined. */
export async function get_model_connection(
	db: Db,
	workspace_id: string,
	connection_id: string,
): Promise<ModelCheckConnection | undefined> {
	const connections = await list_model_check_connections(
		db,
		workspace_id,
	);

	return connections.find(
		(connection) => connection.id === connection_id,
	);
}
