import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
	config_path,
	database_url,
	prepare_config,
	type ServiceConfig,
} from './config.ts';

const directory = '/var/lib/werker';
const action = process.argv[2];

/** A service's own secrets; other services' volumes are not mounted. */
function read<Service extends keyof ServiceConfig>(
	service: Service,
): ServiceConfig[Service] {
	return JSON.parse(
		readFileSync(config_path(directory, service), 'utf8'),
	);
}

/** The public key the web app seals credentials with, from the master key. */
function seal_public_key(master_key: string) {
	return execFileSync(
		process.execPath,
		['apps/worker/src/seal-public-key.ts'],
		{
			env: { ...process.env, WERKER_SECRET_KEY: master_key },
			encoding: 'utf8',
		},
	).trim();
}

/** Replace the launcher so Docker's stop signal reaches Node directly. */
function run(script: string, variables: Record<string, string>) {
	const environment = Object.fromEntries(
		Object.entries({
			...process.env,
			NODE_ENV: 'production',
			...variables,
		}).filter(
			(entry): entry is [string, string] => entry[1] !== undefined,
		),
	);

	if (!process.execve)
		throw new Error('The installer needs Node 24.15+ on Linux.');
	process.execve(
		process.execPath,
		[process.execPath, script],
		environment,
	);
}

if (action === 'configure') {
	prepare_config(directory, seal_public_key);
	console.log('Install secrets ready.');
} else if (action === 'setup-code') {
	// Explicit operator command only; never printed by a running service.
	console.log(read('web').setup_code);
} else if (action === 'migrate') {
	const config = read('install');

	run('packages/db/src/cli/provision.ts', {
		WERKER_OWNER_DATABASE_URL: database_url(
			'werker',
			config.postgres_password,
		),
		WERKER_DATABASE_URL: database_url(
			'werker_app',
			config.app_password,
		),
		WERKER_AUTH_DATABASE_URL: database_url(
			'werker_auth',
			config.auth_password,
			true,
		),
	});
} else if (action === 'web') {
	const config = read('web');

	// No master key: the web app seals credentials it cannot open.
	run('apps/web/build/index.js', {
		WERKER_DATABASE_URL: database_url(
			'werker_app',
			config.app_password,
		),
		WERKER_AUTH_DATABASE_URL: database_url(
			'werker_auth',
			config.auth_password,
			true,
		),
		WERKER_AUTH_SECRET: config.auth_secret,
		WERKER_SETUP_CODE: config.setup_code,
		WERKER_SEAL_PUBLIC_KEY: config.seal_public_key,
	});
} else if (action === 'worker') {
	const config = read('worker');

	run('apps/worker/src/main.ts', {
		WERKER_DATABASE_URL: database_url(
			'werker_app',
			config.app_password,
		),
		WERKER_SECRET_KEY: config.master_key,
		// Stable across restarts, separate from legacy/development sandboxes.
		WERKER_SANDBOX_NAMESPACE: createHash('sha256')
			.update(config.master_key)
			.digest('hex')
			.slice(0, 12),
	});
} else {
	throw new Error(
		'Expected configure, migrate, web, worker or setup-code.',
	);
}
