import { adapter_chat_models } from '@werkerai/connections';
import {
	list_allowed_models,
	list_connection_models,
	type Db,
} from '@werkerai/db';

/** Resolve a model using the same availability and workspace allow-list rules as queue_run. */
export async function factory_model_connection(
	db: Db,
	workspace_id: string,
	model_id: string,
	connection_id?: string,
) {
	const [connections, allowed] = await Promise.all([
		list_connection_models(db, workspace_id),
		list_allowed_models(db, workspace_id),
	]);

	if (allowed.length && !allowed.includes(model_id))
		throw new Error(
			'The specialist model is not allowed in this workspace.',
		);

	const connection = connections.find(
		(candidate) =>
			(!connection_id || candidate.id === connection_id) &&
			adapter_chat_models(candidate.adapter).some(
				(model) => model.id === model_id,
			) &&
			(!candidate.model_ids.length ||
				candidate.model_ids.includes(model_id)),
	);

	if (!connection)
		throw new Error(
			'No available connection offers the specialist model.',
		);

	return connection.id;
}

/**
 * The IDs of the models a run in the workspace can use, as core lists
 * them: offered by a connection, not known unavailable to its key, and
 * allowed by the workspace. Oldest connection first.
 */
export async function usable_model_ids(db: Db, workspace_id: string) {
	const [connections, allowed] = await Promise.all([
		list_connection_models(db, workspace_id),
		list_allowed_models(db, workspace_id),
	]);

	const usable = connections.flatMap((connection) =>
		adapter_chat_models(connection.adapter)
			.map((model) => model.id)
			.filter(
				(id) =>
					// No models from a check: availability is not known.
					(!connection.model_ids.length ||
						connection.model_ids.includes(id)) &&
					(!allowed.length || allowed.includes(id)),
			),
	);

	return [...new Set(usable)];
}
