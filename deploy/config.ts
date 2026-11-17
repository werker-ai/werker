import { randomBytes } from 'node:crypto';
import {
	chmodSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

export type InstallConfig = {
	postgres_password: string;
	app_password: string;
	auth_password: string;
	auth_secret: string;
	master_key: string;
	setup_code: string;
};

/** Install-owned secrets, generated once and retained across restarts. */
export function prepare_config(directory: string): InstallConfig {
	mkdirSync(directory, { recursive: true, mode: 0o711 });
	chmodSync(directory, 0o711);
	const path = join(directory, 'config.json');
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

	// Postgres drops to its own UID before reading POSTGRES_PASSWORD_FILE.
	const password_path = join(directory, 'postgres-password');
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
