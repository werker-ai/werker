import {
	add_connection,
	bind_capability,
	connect_auth,
	connect_database,
	dev_user,
	ensure_dev_user,
	list_tenant_connections,
	read_master_key,
	resolve_tenant,
} from '@werkerai/core';

// Dev only: creates the dev user and its tenant, then adds a
// connection for each provider key set in .env that the tenant does
// not have yet. Safe to run again; `pnpm dev` runs it after migrating.
const providers = [
	{ adapter: 'openai', key_env: 'OPENAI_API_KEY' },
	{ adapter: 'fireworks', key_env: 'FIREWORKS_API_KEY' },
	{
		adapter: 'typesafe',
		key_env: 'TYPESAFE_API_KEY',
		bind: { capability: 'classify@1', model_id: 'jev-latest' },
	},
];

const { auth, close } = connect_auth({
	url: process.env.WERKER_AUTH_DATABASE_URL,
	secret: process.env.WERKER_AUTH_SECRET,
});
try {
	await ensure_dev_user(auth);
	console.log(`dev user ${dev_user.email} in ${dev_user.tenant}`);
} finally {
	await close();
}

const db = connect_database(process.env.WERKER_DATABASE_URL);
try {
	const tenant_id = await resolve_tenant(db, dev_user.tenant);
	if (!tenant_id)
		throw new Error(`Unknown tenant ${dev_user.tenant}`);
	if (!process.env.WERKER_SECRET_KEY) {
		console.log('WERKER_SECRET_KEY not set; no connections added');
	} else {
		const master_key = read_master_key(process.env.WERKER_SECRET_KEY);
		const existing = new Set(
			(await list_tenant_connections(db, tenant_id)).map(
				(connection) => connection.adapter,
			),
		);
		for (const provider of providers) {
			const key = process.env[provider.key_env];
			if (!key || existing.has(provider.adapter)) continue;
			const connection_id = await add_connection(db, tenant_id, {
				adapter: provider.adapter,
				key,
				master_key,
			});
			if (provider.bind) {
				await bind_capability(db, tenant_id, {
					capability: provider.bind.capability,
					connection_id,
					model_id: provider.bind.model_id,
				});
			}
			console.log(`connection ${provider.adapter} added`);
		}
	}
} finally {
	await db.close();
}
