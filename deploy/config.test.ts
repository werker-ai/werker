import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
	config_path,
	database_url,
	prepare_config,
} from './config.ts';

// Stands in for the real derivation, which lives in the worker.
const public_key_of = (master_key: string) =>
	createHash('sha256').update(master_key).digest('hex');

function with_directory(run: (directory: string) => void) {
	const directory = mkdtempSync(join(tmpdir(), 'werker-install-'));

	try {
		run(directory);
	} finally {
		rmSync(directory, { recursive: true });
	}
}

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

await test('install secrets persist across configuration runs', () => {
	with_directory((directory) => {
		const first = prepare_config(directory, public_key_of);

		assert.deepEqual(prepare_config(directory, public_key_of), first);
		assert.equal(Buffer.from(first.master_key, 'base64').length, 32);
		assert.equal(Buffer.from(first.auth_secret, 'base64').length, 32);
		assert.equal(
			statSync(config_path(directory, 'install')).mode & 0o777,
			0o600,
		);
		assert.equal(
			readFileSync(join(directory, 'postgres', 'password'), 'utf8'),
			first.postgres_password,
		);
	});
});

await test('the web app is given the public key and never the master key', () => {
	with_directory((directory) => {
		const install = prepare_config(directory, public_key_of);
		const path = config_path(directory, 'web');

		assert.deepEqual(read(path), {
			app_password: install.app_password,
			auth_password: install.auth_password,
			auth_secret: install.auth_secret,
			setup_code: install.setup_code,
			seal_public_key: public_key_of(install.master_key),
		});
		assert.ok(
			!readFileSync(path, 'utf8').includes(install.master_key),
		);
		assert.ok(
			!readFileSync(path, 'utf8').includes(install.postgres_password),
		);
		assert.equal(statSync(path).mode & 0o777, 0o600);
	});
});

await test('the worker is given the master key and no sign-in secrets', () => {
	with_directory((directory) => {
		const install = prepare_config(directory, public_key_of);
		const path = config_path(directory, 'worker');

		assert.deepEqual(read(path), {
			app_password: install.app_password,
			master_key: install.master_key,
		});
		assert.equal(statSync(path).mode & 0o777, 0o600);
	});
});

await test('database URLs carry the separate roles and auth search path', () => {
	const url = new URL(
		database_url('werker_auth', 'example@password', true),
	);

	assert.equal(url.hostname, 'postgres');
	assert.equal(url.port, '5432');
	assert.equal(url.username, 'werker_auth');
	assert.equal(decodeURIComponent(url.password), 'example@password');
	assert.equal(
		url.searchParams.get('options'),
		'-c search_path=auth',
	);
});
