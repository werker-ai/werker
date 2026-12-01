import {
	mkdtempSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	load_config,
	remove_config,
	save_config,
	werker_url,
} from './config.ts';

let home: string;

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), 'werker-cli-'));
});

afterEach(() => rmSync(home, { recursive: true }));

const env = (more: Record<string, string> = {}) => ({
	XDG_CONFIG_HOME: home,
	...more,
});

const saved = { url: 'https://werker.example', key: 'wk_saved' };

test('a saved key is read back, and only its owner can read the file', () => {
	const path = save_config(saved, env());

	expect(load_config(env())).toEqual(saved);
	expect(statSync(path).mode & 0o777).toBe(0o600);
});

test('a file others could read is closed when the key is saved again', () => {
	const path = save_config(saved, env());

	writeFileSync(path, '{}', { mode: 0o644 });
	save_config(saved, env());
	expect(statSync(path).mode & 0o777).toBe(0o600);
});

test('the environment wins', () => {
	save_config(saved, env());
	expect(
		load_config(
			env({
				WERKER_URL: 'https://other.example/app',
				WERKER_API_KEY: 'wk_env',
			}),
		),
	).toEqual({ url: 'https://other.example', key: 'wk_env' });
});

test('a saved key is never sent to another address', () => {
	save_config(saved, env());
	expect(() =>
		load_config(env({ WERKER_URL: 'https://other.example' })),
	).toThrow('There is no API key for https://other.example');
});

test('without an address or a key it says how to sign in', () => {
	expect(() => load_config(env())).toThrow('werker login');
});

test.each([
	['https://werker.example/runs', 'https://werker.example'],
	['http://localhost:5231', 'http://localhost:5231'],
])('%s is used as %s', (given, url) => {
	expect(werker_url(given)).toBe(url);
});

test.each(['http://werker.example', 'werker', 'ftp://x.example'])(
	'%s is refused',
	(given) => {
		expect(() => werker_url(given)).toThrow();
	},
);

test('logging out forgets the key', () => {
	save_config(saved, env());
	expect(remove_config(env())).toBe(true);
	expect(remove_config(env())).toBe(false);
	expect(() => load_config(env())).toThrow('Not signed in');
});
