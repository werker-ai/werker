import {
	classify_implementations,
	open_secret,
	secret_context,
	with_installation_token,
} from '@werkerai/connections';
import {
	factory_run_allowed_tools,
	list_capability_bindings,
	list_service_connections,
	type BoundConnection,
} from '@werkerai/db';
import type { RuntimeConnection } from '../../tools/service-tools.ts';
import type { RunScope } from '../scope.ts';

/** What of the workspace's connections this run may use. */
export type RunConnections = {
	/** Whether the run may use the tool; a factory member's preferences limit it. */
	permits: (name: string) => boolean;
	/** The workspace's service connections as they are now, keys opened. */
	load_services: () => Promise<RuntimeConnection[]>;
	/** The service connections when the run started. */
	services: RuntimeConnection[];
	/** The workspace's bound capabilities the run may use, each with its own key. */
	bindings: BoundConnection[];
	/** The bindings that have an implementation, so become tools. */
	tool_bindings: BoundConnection[];
};

/**
 * A GitHub App connection with an installation token in place of its
 * private key. When GitHub refuses one, the connection is left with no
 * key, so its calls and Git grant fail rather than the whole run.
 */
async function installation_token(
	connection: RuntimeConnection,
): Promise<RuntimeConnection> {
	try {
		return await with_installation_token(connection);
	} catch (cause) {
		console.error(
			`GitHub App token not issued (${connection.id.slice(0, 8)}): ${cause instanceof Error ? cause.message : String(cause)}`,
		);
		const { key: _private_key, ...without_key } = connection;

		return without_key;
	}
}

export async function load_connections(
	scope: RunScope,
): Promise<RunConnections> {
	const { db, workspace_id, run_id, master_key } = scope;

	const allowed_tools = await factory_run_allowed_tools(
		db,
		workspace_id,
		run_id,
	);

	const permits = (name: string) =>
		allowed_tools === null || allowed_tools.includes(name);

	const load_services = async (): Promise<RuntimeConnection[]> => {
		const opened = (
			await list_service_connections(db, workspace_id)
		).map((connection) => {
			const service: RuntimeConnection = {
				id: connection.id,
				adapter: connection.adapter,
				name: connection.name,
				base_url: connection.base_url,
				config: connection.config,
			};

			if (connection.secret_id && connection.sealed)
				service.key = open_secret(
					master_key,
					connection.sealed,
					secret_context(workspace_id, connection.secret_id),
				);

			return service;
		});

		return Promise.all(opened.map(installation_token));
	};

	const services = await load_services();

	const bindings = (
		await list_capability_bindings(db, workspace_id)
	).filter((binding) => permits(binding.name));

	const tool_bindings = bindings.filter((binding) =>
		classify_implementations.some(
			(implementation) =>
				implementation.name === binding.name &&
				implementation.version === binding.version,
		),
	);

	return {
		permits,
		load_services,
		services,
		bindings,
		tool_bindings,
	};
}
