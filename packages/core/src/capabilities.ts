import {
	bind_capabilities,
	classify_implementations,
	open_secret,
	secret_context,
} from '@werkerai/connections';
import { list_capability_bindings } from '@werkerai/db';
import type { JsonValue } from '@werkerai/domain';
import type { Database } from './database.ts';

/**
 * Calls a capability bound for a workspace (for example `classify`)
 * outside a run, with the bound connection's key. Throws when it is not
 * bound.
 */
export async function call_capability(
	db: Database,
	workspace_id: string,
	master_key: Buffer,
	name: string,
	args: JsonValue,
) {
	const bindings = (
		await list_capability_bindings(db, workspace_id)
	).filter((binding) => binding.name === name);

	if (!bindings.length) {
		throw new Error(`${name} is not bound for this workspace`);
	}

	const [tool] = await bind_capabilities({
		bindings,
		connections: bindings.map((binding) => {
			const connection = {
				id: binding.connection_id,
				adapter: binding.adapter,
			};

			return binding.secret_id
				? { ...connection, secret_ref: binding.secret_id }
				: connection;
		}),
		implementations: classify_implementations,
		resolve_secret: async (secret_id) => {
			const sealed = bindings.find(
				(binding) => binding.secret_id === secret_id,
			)?.sealed;

			return sealed
				? open_secret(
						master_key,
						sealed,
						secret_context(workspace_id, secret_id),
					)
				: undefined;
		},
	});

	return tool!.run(args);
}
