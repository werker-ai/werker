import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { CliError, exit_codes, usage } from './failure.ts';

export type Config = { readonly url: string; readonly key: string };

type Environment = Readonly<Record<string, string | undefined>>;

export const config_path = (env: Environment = process.env) =>
	join(
		env.XDG_CONFIG_HOME || join(homedir(), '.config'),
		'werker',
		'config.json',
	);

const local_hosts = new Set(['localhost', '127.0.0.1', '[::1]']);

/** A Werker's address, without a path. A key is never sent in the clear. */
export function werker_url(text: string) {
	let url: URL;

	try {
		url = new URL(text);
	} catch {
		throw usage(
			`${text} is not an address. Use one like https://app.werker.cloud.`,
		);
	}

	if (
		url.protocol !== 'https:' &&
		!(url.protocol === 'http:' && local_hosts.has(url.hostname))
	)
		throw usage(
			'Use an https:// address, so the key is not sent in the clear.',
		);

	return url.origin;
}

function read_file(path: string): Partial<Config> {
	if (!existsSync(path)) return {};

	try {
		return JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		throw new CliError(
			`${path} could not be read. Run werker login again.`,
		);
	}
}

/**
 * Where Werker is and the key to it: from the environment, else from
 * `werker login`. A saved key is only ever used with the address it was
 * saved for.
 */
export function load_config(env: Environment = process.env): Config {
	const saved = read_file(config_path(env));
	const address = env.WERKER_URL || saved.url;

	if (!address)
		throw new CliError(
			'Not signed in. Run werker login --url <address>, or set WERKER_URL and WERKER_API_KEY.',
			exit_codes.refused,
		);

	const url = werker_url(address);

	const key =
		env.WERKER_API_KEY || (saved.url === url ? saved.key : undefined);

	if (!key)
		throw new CliError(
			`There is no API key for ${url}. Run werker login --url ${url}, or set WERKER_API_KEY.`,
			exit_codes.refused,
		);

	return { url, key };
}

/** Saves the key where only this user can read it. */
export function save_config(
	config: Config,
	env: Environment = process.env,
) {
	const path = config_path(env);

	mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
	writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`, {
		mode: 0o600,
	});
	// `mode` only applies to a new file.
	chmodSync(path, 0o600);

	return path;
}

/** Forgets the saved key. False when there was none. */
export function remove_config(env: Environment = process.env) {
	const path = config_path(env);

	if (!existsSync(path)) return false;
	rmSync(path);

	return true;
}
