import {
	check_connection,
	open_secret,
	seal_secret,
	secret_context,
	validate_connection_setup,
} from '@werkerai/connections';
import {
	insert_connection,
	read_connection,
	remove_connection,
	save_connection_check,
	update_connection,
	type ManagedConnection,
} from '@werkerai/db';
import type {
	ConnectionCheck,
	ManagedConnectionInput,
} from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { is_id } from './ids.ts';
import type { Database } from './runs.ts';

async function require_connection(
	db: Database,
	tenant_id: string,
	id: string,
) {
	if (!is_id(id)) throw new TypeError('Unknown connection.');
	const connection = await read_connection(db, tenant_id, id);

	if (!connection) throw new TypeError('Unknown connection.');

	return connection;
}

function credential(
	connection: ManagedConnection | undefined,
	tenant_id: string,
	master_key: Buffer,
) {
	if (!connection?.secret_id || !connection.sealed) return undefined;

	try {
		return open_secret(
			master_key,
			connection.sealed,
			secret_context(tenant_id, connection.secret_id),
		);
	} catch {
		throw new TypeError(
			'The stored credential could not be opened. Replace it and try again.',
		);
	}
}

/** Check before saving; failures leave the existing credential untouched. */
export async function save_tenant_connection(
	db: Database,
	tenant_id: string,
	input: ManagedConnectionInput,
	master_key: Buffer,
): Promise<string> {
	const existing =
		input.id === undefined
			? undefined
			: await require_connection(db, tenant_id, input.id);

	if (existing && existing.adapter !== input.adapter)
		throw new TypeError(
			'A connection’s adapter cannot be changed. Create a new connection instead.',
		);

	const config = input.config ?? existing?.config ?? {};

	const key =
		config.auth === 'none'
			? undefined
			: (input.key?.trim() ??
				credential(existing, tenant_id, master_key));

	const setup = {
		...input,
		name: input.name.trim(),
		base_url: input.base_url?.trim(),
		config,
		key,
	};

	validate_connection_setup(setup);
	const result = await safe_check(setup);

	if (!result.ok) throw new TypeError(result.message);

	const secret_id = randomUUID();

	const secret = key
		? {
				id: secret_id,
				sealed: seal_secret(
					master_key,
					key,
					secret_context(tenant_id, secret_id),
				),
			}
		: null;

	if (!existing) {
		return insert_connection(db, tenant_id, {
			adapter: setup.adapter,
			name: setup.name,
			base_url: setup.base_url ?? null,
			config,
			checked: true,
			secret,
		});
	}

	return update_connection(
		db,
		tenant_id,
		existing.id,
		existing.revision,
		{
			name: setup.name,
			base_url: setup.base_url ?? null,
			config,
			secret:
				input.key === undefined && config.auth !== 'none'
					? undefined
					: secret,
		},
	);
}

export async function remove_tenant_connection(
	db: Database,
	tenant_id: string,
	id: string,
): Promise<void> {
	if (!is_id(id)) throw new TypeError('Unknown connection.');
	await remove_connection(db, tenant_id, id);
}

async function safe_check(
	setup: Parameters<typeof check_connection>[0],
): Promise<ConnectionCheck> {
	try {
		return await check_connection(setup);
	} catch {
		// Even a transport/adapter exception must not expose headers or keys.
		return {
			ok: false,
			message:
				'Connection check failed. Check its settings and try again.',
		};
	}
}

export async function check_tenant_connection(
	db: Database,
	tenant_id: string,
	id: string,
	master_key: Buffer,
): Promise<ConnectionCheck> {
	const connection = await require_connection(db, tenant_id, id);
	let result: ConnectionCheck;

	try {
		result = await safe_check({
			adapter: connection.adapter,
			base_url: connection.base_url,
			config: connection.config,
			key: credential(connection, tenant_id, master_key),
		});
	} catch {
		result = {
			ok: false,
			message:
				'The stored credential could not be opened. Replace it and try again.',
		};
	}

	await save_connection_check(
		db,
		tenant_id,
		id,
		connection.revision,
		result,
	);

	return result;
}
