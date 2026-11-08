import {
	add_connection,
	connect_database,
	read_master_key,
	resolve_dev_tenant,
} from '@werkerai/core';
import { parseArgs } from 'node:util';

// Adds a tenant connection. The key is read from the environment
// variable named by --key-env (load it with nopeek) and is never
// printed; only its encrypted form is stored.
const { values } = parseArgs({
	options: {
		tenant: { type: 'string', default: 'tenant-a' },
		adapter: { type: 'string', default: 'openai' },
		'key-env': { type: 'string', default: 'OPENAI_API_KEY' },
		'base-url': { type: 'string' },
	},
});

const key = process.env[values['key-env']];
if (!key) throw new Error(`${values['key-env']} is not set`);

const db = connect_database(process.env.WERKER_DATABASE_URL);
try {
	const tenant_id = await resolve_dev_tenant(db, values.tenant);
	if (!tenant_id) throw new Error(`Unknown tenant ${values.tenant}`);
	const connection_id = await add_connection(db, tenant_id, {
		adapter: values.adapter,
		key,
		base_url: values['base-url'],
		master_key: read_master_key(process.env.WERKER_SECRET_KEY),
	});
	console.log(
		`connection ${connection_id} (${values.adapter}) added to ${values.tenant}`,
	);
} finally {
	await db.close();
}
