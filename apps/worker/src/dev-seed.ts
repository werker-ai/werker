import {
	add_connection,
	bind_capability,
	connect_auth,
	connect_database,
	dev_user,
	ensure_dev_user,
	get_instance_settings,
	list_workspace_connections,
	read_master_key,
	resolve_workspace,
	update_instance_settings,
} from '@werkerai/core';

// Dev only: creates the dev user and its workspace, then adds a
// connection for each provider key set in .env that the workspace does
// not have yet. With no sandbox host set, it sets WERKER_SANDBOX_HOST
// (such as ssh://user@box) as the instance's. Safe to run again;
// `pnpm dev` runs it after migrating.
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
	console.log(`dev user ${dev_user.email} in ${dev_user.workspace}`);
} finally {
	await close();
}

const db = connect_database(process.env.WERKER_DATABASE_URL);

try {
	const workspace_id = await resolve_workspace(
		db,
		dev_user.workspace,
	);

	if (!workspace_id)
		throw new Error(`Unknown workspace ${dev_user.workspace}`);

	if (!process.env.WERKER_SECRET_KEY) {
		console.log('WERKER_SECRET_KEY not set; no connections added');
	} else {
		const master_key = read_master_key(process.env.WERKER_SECRET_KEY);

		const existing = new Set(
			(await list_workspace_connections(db, workspace_id)).map(
				(connection) => connection.adapter,
			),
		);

		for (const provider of providers) {
			const key = process.env[provider.key_env];

			if (!key || existing.has(provider.adapter)) continue;

			const connection_id = await add_connection(db, workspace_id, {
				adapter: provider.adapter,
				key,
				master_key,
			});

			if (provider.bind) {
				await bind_capability(db, workspace_id, {
					capability: provider.bind.capability,
					connection_id,
					model_id: provider.bind.model_id,
				});
			}

			console.log(`connection ${provider.adapter} added`);
		}
	}

	// The instance's sandbox host, until an instance admin sets one in
	// Admin → Sandboxes; with dev network access to the npm registry.
	const sandbox_host = process.env.WERKER_SANDBOX_HOST?.trim();
	const settings = await get_instance_settings(db);

	if (sandbox_host && !settings.sandbox_host) {
		await update_instance_settings(db, {
			sandbox_host,
			sandbox_network: 'gateway',
			sandbox_allowed_hosts: ['registry.npmjs.org'],
		});
		console.log(`sandbox host ${sandbox_host}`);
	} else if (!settings.sandbox_host) {
		console.log(
			'no sandbox host: set one in Admin → Sandboxes, or WERKER_SANDBOX_HOST in .env',
		);
	}
} finally {
	await db.close();
}
