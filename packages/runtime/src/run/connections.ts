import {
	classify_implementations,
	open_secret,
	secret_context,
} from '@werkerai/connections';
import {
	factory_run_allowed_tools,
	list_capability_bindings,
	list_service_connections,
	type BoundConnection,
} from '@werkerai/db';
import type { RuntimeConnection } from '../service-tools.ts';
import type { RunScope } from './scope.ts';

/** What of the tenant's connections this run may use. */
export type RunConnections = {
	/** Whether the run may use the tool; a factory member's preferences limit it. */
	permits: (name: string) => boolean;
	/** The tenant's service connections as they are now, keys opened. */
	load_services: () => Promise<RuntimeConnection[]>;
	/** The service connections when the run started. */
	services: RuntimeConnection[];
	/** The tenant's bound capabilities the run may use, each with its own key. */
	bindings: BoundConnection[];
	/** The bindings that have an implementation, so become tools. */
	tool_bindings: BoundConnection[];
};

export async function load_connections(
	scope: RunScope,
): Promise<RunConnections> {
	const { db, tenant_id, run_id, master_key } = scope;

	const allowed_tools = await factory_run_allowed_tools(
		db,
		tenant_id,
		run_id,
	);

	const permits = (name: string) =>
		allowed_tools === null || allowed_tools.includes(name);

	const load_services = async (): Promise<RuntimeConnection[]> =>
		(await list_service_connections(db, tenant_id)).map(
			(connection) => {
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
						secret_context(tenant_id, connection.secret_id),
					);

				return service;
			},
		);

	const services = await load_services();

	const bindings = (
		await list_capability_bindings(db, tenant_id)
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
