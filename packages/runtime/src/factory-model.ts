import { adapter_chat_models } from '@werkerai/connections';
import {
	list_allowed_models,
	list_connection_models,
	type Db,
} from '@werkerai/db';

/** Resolve a model using the same availability and tenant allow-list rules as queue_run. */
export async function factory_model_connection(
	db: Db,
	tenant_id: string,
	model_id: string,
	connection_id?: string,
) {
	const [connections, allowed] = await Promise.all([
		list_connection_models(db, tenant_id),
		list_allowed_models(db, tenant_id),
	]);

	if (allowed.length && !allowed.includes(model_id))
		throw new Error(
			'The specialist model is not allowed in this tenant.',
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
