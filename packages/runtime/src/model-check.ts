import {
	adapter_lists_models,
	fetch_available_models,
	open_secret,
	secret_context,
} from '@werkerai/connections';
import {
	connection_workspaces,
	list_model_check_connections,
	models_check_channel,
	save_connection_models,
	type Db,
} from '@werkerai/db';

/** How often a worker re-checks every workspace's models. */
const check_all_ms = 60 * 60_000;

const message_of = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

/**
 * Asks each of a workspace's model connections which models its key can
 * use, and records the answer or why it failed. Connections whose
 * adapter cannot list models (such as a sandbox host) are skipped.
 */
export async function check_workspace_models(
	db: Db,
	master_key: Buffer,
	workspace_id: string,
) {
	for (const connection of await list_model_check_connections(
		db,
		workspace_id,
	)) {
		if (!adapter_lists_models(connection.adapter)) continue;
		let result: { model_ids: string[] } | { error: string };

		try {
			if (!connection.secret_id || !connection.sealed) {
				throw new Error('The connection has no key');
			}

			// Decrypted only for this request; never stored or logged.
			const key = open_secret(
				master_key,
				connection.sealed,
				secret_context(workspace_id, connection.secret_id),
			);

			result = {
				model_ids: await fetch_available_models({
					adapter: connection.adapter,
					base_url: connection.base_url,
					key,
				}),
			};
		} catch (error) {
			result = { error: message_of(error) };
		}

		await save_connection_models(
			db,
			workspace_id,
			connection.id,
			result,
			connection.revision,
		);
		console.log(
			`models check ${connection.adapter} (${connection.id.slice(0, 8)}): ${'error' in result ? `failed: ${result.error}` : `${result.model_ids.length} models`}`,
		);
	}
}

/**
 * Keeps every workspace's model lists current: all workspaces now and
 * every hour, and one workspace when `models_check` names it (a
 * connection was added, or an admin asked). Several workers may check
 * the same workspace; the last answer wins.
 */
export async function start_model_checks(db: Db, master_key: Buffer) {
	const check = (workspace_id: string) =>
		check_workspace_models(db, master_key, workspace_id).catch(
			(error) =>
				console.error(
					`models check failed for workspace ${workspace_id}: ${message_of(error)}`,
				),
		);

	const check_all = async () => {
		try {
			for (const workspace_id of await connection_workspaces(db)) {
				await check(workspace_id);
			}
		} catch (error) {
			console.error(`models check failed: ${message_of(error)}`);
		}
	};

	const unlisten = await db.listen(
		models_check_channel,
		(workspace_id) => {
			// No payload: a notification may have been missed; check all.
			void (workspace_id ? check(workspace_id) : check_all());
		},
	);

	const timer = setInterval(() => void check_all(), check_all_ms);
	void check_all();

	return () => {
		clearInterval(timer);
		unlisten();
	};
}
