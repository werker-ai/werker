import {
	adapter_chat_models,
	adapter_offers_model,
	parse_master_key,
	sandbox_adapters,
	seal_secret,
	secret_context,
} from '@werkerai/connections';
import {
	insert_connection,
	list_connection_summaries,
	list_connections,
	upsert_capability_binding,
} from '@werkerai/db';
import type { RunModel } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import type { Database } from './runs.ts';

/** Decodes the install's master key (`WERKER_SECRET_KEY`). */
export function read_master_key(encoded: string | undefined) {
	return parse_master_key(encoded);
}

/**
 * Adds a connection for a tenant. The key is encrypted with the master
 * key before it leaves this process; the database stores only the
 * sealed value.
 */
export function add_connection(
	db: Database,
	tenant_id: string,
	input: {
		adapter: string;
		/** Omitted for a connection that needs no key, such as a sandbox host reached over SSH. */
		key?: string | undefined;
		base_url?: string | undefined;
		master_key: Buffer;
	},
) {
	const key = input.key?.trim();
	if (input.key !== undefined && !key) {
		throw new TypeError('The key is empty.');
	}
	const secret_id = randomUUID();
	return insert_connection(db, tenant_id, {
		adapter: input.adapter,
		base_url: input.base_url ?? null,
		secret: key
			? {
					id: secret_id,
					sealed: seal_secret(
						input.master_key,
						key,
						secret_context(tenant_id, secret_id),
					),
				}
			: null,
	});
}

/**
 * Capabilities Werker can bind: model capabilities name the model type
 * they need; others name the adapters that can serve them.
 */
const bindable: Readonly<
	Record<
		string,
		| { model_type: 'classifier'; adapters?: undefined }
		| { model_type?: undefined; adapters: readonly string[] }
	>
> = {
	'classify@1': { model_type: 'classifier' },
	'shell@1': { adapters: Object.keys(sandbox_adapters) },
};

/**
 * Serves a capability (for example `classify@1` or `shell@1`) for a
 * tenant through one of its connections, and for model capabilities
 * that connection's model.
 */
export async function bind_capability(
	db: Database,
	tenant_id: string,
	input: {
		capability: string;
		connection_id: string;
		model_id?: string | undefined;
	},
) {
	const rule = bindable[input.capability];
	if (!rule) {
		throw new TypeError(
			`Unknown capability ${input.capability}; known: ${Object.keys(bindable).join(', ')}.`,
		);
	}
	const connection = (await list_connections(db, tenant_id)).find(
		(candidate) => candidate.id === input.connection_id,
	);
	if (!connection) throw new TypeError('Unknown connection.');
	if (rule.model_type) {
		if (
			!input.model_id ||
			!adapter_offers_model(
				connection.adapter,
				input.model_id,
				rule.model_type,
			)
		) {
			throw new TypeError(
				`The ${connection.adapter} connection has no ${rule.model_type} model ${input.model_id ?? '(none given)'}.`,
			);
		}
	} else if (!rule.adapters.includes(connection.adapter)) {
		throw new TypeError(
			`${input.capability} needs one of: ${rule.adapters.join(', ')}.`,
		);
	}
	const [name, version] = input.capability.split('@') as [
		string,
		string,
	];
	await upsert_capability_binding(db, tenant_id, {
		name,
		version,
		connection_id: connection.id,
		...(rule.model_type ? { model_id: input.model_id } : {}),
	});
}

/**
 * The tenant's connections for display: adapter, base URL, when added,
 * and the capabilities each serves. Never keys.
 */
export function list_tenant_connections(
	db: Database,
	tenant_id: string,
) {
	return list_connection_summaries(db, tenant_id);
}

/**
 * The chat models the tenant's connections offer, oldest connection
 * first; a model offered twice is listed once, under the connection a
 * run would use. There is no default model setting yet.
 */
export async function list_run_models(
	db: Database,
	tenant_id: string,
): Promise<RunModel[]> {
	const seen = new Set<string>();
	const models: RunModel[] = [];
	for (const connection of await list_connections(db, tenant_id)) {
		for (const model of adapter_chat_models(connection.adapter)) {
			if (seen.has(model.id)) continue;
			seen.add(model.id);
			models.push({
				id: model.id,
				label: model.name,
				adapter: connection.adapter,
			});
		}
	}
	return models;
}
