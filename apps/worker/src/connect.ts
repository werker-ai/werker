import {
	add_connection,
	bind_capability,
	connect_database,
	read_master_key,
	record_system_action,
	resolve_workspace,
} from '@werkerai/core';
import { parseArgs } from 'node:util';

// Adds a workspace connection. The key is read from the environment
// variable named by --key-env (load it with nopeek) and is never
// printed; only its encrypted form is stored.
const { values } = parseArgs({
	options: {
		workspace: { type: 'string', default: 'workspace-a' },
		adapter: { type: 'string', default: 'openai' },
		'key-env': { type: 'string', default: 'OPENAI_API_KEY' },
		'base-url': { type: 'string' },
		// Serve a capability through this connection, e.g. classify@1.
		bind: { type: 'string' },
		// The connection's model that serves --bind, e.g. jev-latest.
		model: { type: 'string' },
	},
});

// --key-env none: a connection without a key (a sandbox host over SSH).
const key =
	values['key-env'] === 'none'
		? undefined
		: process.env[values['key-env']];

if (values['key-env'] !== 'none' && !key) {
	throw new Error(`${values['key-env']} is not set`);
}

const db = connect_database(process.env.WERKER_DATABASE_URL);

try {
	const workspace_id = await resolve_workspace(db, values.workspace);

	if (!workspace_id)
		throw new Error(`Unknown workspace ${values.workspace}`);

	const connection_id = await add_connection(db, workspace_id, {
		adapter: values.adapter,
		key,
		base_url: values['base-url'],
		master_key: read_master_key(process.env.WERKER_SECRET_KEY),
	});

	// Which adapter and where: never the key.
	await record_system_action(db, workspace_id, {
		action: 'connection.saved',
		message: `Connected ${values.adapter}.`,
		entities: [
			{
				type: 'connection',
				id: connection_id,
				label: values.adapter,
				role: 'primary',
			},
		],
		data: {
			adapter: values.adapter,
			changed: false,
			script: 'connect',
		},
	});

	console.log(
		`connection ${connection_id} (${values.adapter}) added to ${values.workspace}`,
	);

	if (values.bind) {
		await bind_capability(db, workspace_id, {
			capability: values.bind,
			connection_id,
			model_id: values.model,
		});
		console.log(
			`${values.bind} served by ${values.adapter}${values.model ? `/${values.model}` : ''}`,
		);
	}
} finally {
	await db.close();
}
