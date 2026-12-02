import {
	adapter_classifiers,
	classify_implementations,
} from '@werkerai/connections';
import {
	list_capability_bindings,
	list_connections,
} from '@werkerai/db';
import { bind_capability } from './connections.ts';
import type { Database } from '../database.ts';

/** Adapters whose connections can serve classify@1. */
const classifying = new Set(
	classify_implementations.map(
		(implementation) => implementation.adapter,
	),
);

/**
 * The workspace's decision model: which connection and model serve
 * classify@1 now (null for none), and every classifier its connections
 * offer, with its name and price per million input tokens.
 */
export async function get_classifier_choice(
	db: Database,
	workspace_id: string,
) {
	const [connections, bindings] = await Promise.all([
		list_connections(db, workspace_id),
		list_capability_bindings(db, workspace_id),
	]);

	const bound = bindings.find(
		(binding) =>
			binding.name === 'classify' && binding.version === '1',
	);

	return {
		current: bound?.model_id
			? {
					connection_id: bound.connection_id,
					model_id: bound.model_id,
				}
			: null,
		choices: connections.flatMap((connection) =>
			classifying.has(connection.adapter)
				? adapter_classifiers(connection.adapter).map((model) => ({
						connection_id: connection.id,
						adapter: connection.adapter,
						...model,
					}))
				: [],
		),
	};
}

/**
 * Serves classify@1 with this connection's classifier model, in place
 * of the one bound before. Throws a TypeError when the connection is
 * not the workspace's or does not offer the model.
 */
export function set_classifier(
	db: Database,
	workspace_id: string,
	choice: { connection_id: string; model_id: string },
) {
	return bind_capability(db, workspace_id, {
		capability: 'classify@1',
		...choice,
	});
}
