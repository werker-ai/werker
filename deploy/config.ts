import { randomBytes } from 'node:crypto';
import {
	chmodSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

/** Every install secret. Only `configure` and `migrate` can read it. */
export type InstallConfig = {
	postgres_password: string;
	app_password: string;
	auth_password: string;
	auth_secret: string;
	master_key: string;
	setup_code: string;
};

/**
 * What the web app is given. It can seal connection credentials with
 * the public key but holds nothing that opens them.
 */
export type WebConfig = Pick<
	InstallConfig,
	'app_password' | 'auth_password' | 'auth_secret' | 'setup_code'
> & { seal_public_key: string };

/** What the worker is given: the master key, and no sign-in secrets. */
export type WorkerConfig = Pick<
	InstallConfig,
	'app_password' | 'master_key'
>;

export type ServiceConfig = {
	install: InstallConfig;
	web: WebConfig;
	worker: WorkerConfig;
};

/** Where a service's own secrets are mounted, under the install directory. */
export const config_path = (
	directory: string,
	service: keyof ServiceConfig,
) => join(directory, service, 'config.json');

function write_private(
	path: string,
	value: WebConfig | WorkerConfig,
) {
	writeFileSync(path, JSON.stringify(value), { mode: 0o600 });
	chmodSync(path, 0o600);
}

/**
 * Install-owned secrets, generated once and retained across restarts.
 * Each service's subdirectory is a separate volume, so a service is
 * handed only its own secrets; they are rewritten from the install
 * copy on every start.
 */
export function prepare_config(
	directory: string,
	seal_public_key: (master_key: string) => string,
): InstallConfig {
	for (const [name, mode] of [
		['install', 0o700],
		['web', 0o700],
		['worker', 0o700],
		// Postgres drops to its own UID before reading its password file.
		['postgres', 0o711],
	] as const) {
		mkdirSync(join(directory, name), { recursive: true, mode });
		chmodSync(join(directory, name), mode);
	}

	const path = config_path(directory, 'install');
	let config: InstallConfig;

	try {
		config = JSON.parse(readFileSync(path, 'utf8'));
	} catch (failure) {
		if (
			!(
				failure instanceof Error &&
				'code' in failure &&
				failure.code === 'ENOENT'
			)
		)
			throw failure;
		config = {
			postgres_password: randomBytes(32).toString('hex'),
			app_password: randomBytes(32).toString('hex'),
			auth_password: randomBytes(32).toString('hex'),
			auth_secret: randomBytes(32).toString('base64'),
			master_key: randomBytes(32).toString('base64'),
			setup_code: randomBytes(24).toString('hex'),
		};
		writeFileSync(path, JSON.stringify(config), {
			flag: 'wx',
			mode: 0o600,
		});
	}

	const web: WebConfig = {
		app_password: config.app_password,
		auth_password: config.auth_password,
		auth_secret: config.auth_secret,
		setup_code: config.setup_code,
		seal_public_key: seal_public_key(config.master_key),
	};

	const worker: WorkerConfig = {
		app_password: config.app_password,
		master_key: config.master_key,
	};

	write_private(config_path(directory, 'web'), web);
	write_private(config_path(directory, 'worker'), worker);

	const password_path = join(directory, 'postgres', 'password');

	writeFileSync(password_path, config.postgres_password, {
		mode: 0o644,
	});
	chmodSync(password_path, 0o644);

	return config;
}

export function database_url(
	role: string,
	password: string,
	auth = false,
) {
	const url = new URL('postgresql://postgres:5432/werker');
	url.username = role;
	url.password = password;

	if (auth) url.searchParams.set('options', '-c search_path=auth');

	return url.href;
}
