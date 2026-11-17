import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
	database_url,
	prepare_config,
	type InstallConfig,
} from './config.ts';

const directory = '/var/lib/werker';
const action = process.argv[2];

if (action === 'configure') {
	prepare_config(directory);
	console.log('Install secrets ready.');
} else {
	const config: InstallConfig = JSON.parse(
		readFileSync(`${directory}/config.json`, 'utf8'),
	);

	if (action === 'setup-code') {
		// Explicit operator command only; never printed by a running service.
		console.log(config.setup_code);
	} else {
		process.env.NODE_ENV = 'production';
		process.env.WERKER_DATABASE_URL = database_url(
			'werker_app',
			config.app_password,
		);
		process.env.WERKER_AUTH_DATABASE_URL = database_url(
			'werker_auth',
			config.auth_password,
			true,
		);
		process.env.WERKER_AUTH_SECRET = config.auth_secret;
		process.env.WERKER_SECRET_KEY = config.master_key;
		let script: string;

		if (action === 'migrate') {
			process.env.WERKER_OWNER_DATABASE_URL = database_url(
				'werker',
				config.postgres_password,
			);
			script = 'packages/db/src/cli/provision.ts';
		} else if (action === 'web') {
			process.env.WERKER_SETUP_CODE = config.setup_code;
			script = 'apps/web/build/index.js';
		} else if (action === 'worker') {
			// Stable across restarts, separate from legacy/development sandboxes.
			process.env.WERKER_SANDBOX_NAMESPACE = createHash('sha256')
				.update(config.master_key)
				.digest('hex')
				.slice(0, 12);
			script = 'apps/worker/src/main.ts';
		} else {
			throw new Error(
				'Expected configure, migrate, web, worker or setup-code.',
			);
		}

		const environment = Object.fromEntries(
			Object.entries(process.env).filter(
				(entry): entry is [string, string] => entry[1] !== undefined,
			),
		);

		// Replace the launcher so Docker's stop signal reaches Node directly.
		if (!process.execve)
			throw new Error('The installer needs Node 24.15+ on Linux.');
		process.execve(
			process.execPath,
			[process.execPath, script],
			environment,
		);
	}
}
