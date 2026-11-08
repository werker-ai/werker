import {
	parse_master_key,
	seal_secret,
	secret_context,
} from '@werkerai/connections';
import { insert_connection } from '@werkerai/db';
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
