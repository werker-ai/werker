import {
	adapter_offers_model,
	parse_master_key,
	seal_secret,
	secret_context,
} from '@werkerai/connections';
import {
	insert_connection,
	list_connection_summaries,
	list_connections,
	upsert_capability_binding,
} from '@werkerai/db';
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
		key: string;
		base_url?: string;
		master_key: Buffer;
	},
) {
	if (!input.key.trim()) throw new TypeError('A key is required.');
	const secret_id = randomUUID();
	return insert_connection(db, tenant_id, {
		adapter: input.adapter,
		base_url: input.base_url ?? null,
		secret: {
			id: secret_id,
			sealed: seal_secret(
				input.master_key,
				input.key.trim(),
				secret_context(tenant_id, secret_id),
			),
		},
	});
}

/** Capabilities Werker can bind, and the model type each one uses. */
const bindable = { 'classify@1': 'classifier' } as const;

/**
 * Serves a capability (for example `classify@1`) for a tenant through
 * one of its connections and that connection's model.
 */
export async function bind_capability(
	db: Database,
	tenant_id: string,
	input: {
		capability: string;
		connection_id: string;
		model_id: string;
	},
) {
	const type = bindable[input.capability as keyof typeof bindable];
	if (!type) {
		throw new TypeError(
			`Unknown capability ${input.capability}; known: ${Object.keys(bindable).join(', ')}.`,
		);
	}
	const connection = (await list_connections(db, tenant_id)).find(
		(candidate) => candidate.id === input.connection_id,
	);
	if (!connection) throw new TypeError('Unknown connection.');
	if (
		!adapter_offers_model(connection.adapter, input.model_id, type)
	) {
		throw new TypeError(
			`The ${connection.adapter} connection has no ${type} model ${input.model_id}.`,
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
		model_id: input.model_id,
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
