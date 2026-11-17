import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { database_url, prepare_config } from './config.ts';

await test('install secrets persist across configuration runs', () => {
	const directory = mkdtempSync(join(tmpdir(), 'werker-install-'));

	try {
		const first = prepare_config(directory);
		assert.deepEqual(prepare_config(directory), first);
		assert.equal(Buffer.from(first.master_key, 'base64').length, 32);
		assert.equal(Buffer.from(first.auth_secret, 'base64').length, 32);
		assert.equal(
			statSync(join(directory, 'config.json')).mode & 0o777,
			0o600,
		);
		assert.equal(
			readFileSync(join(directory, 'postgres-password'), 'utf8'),
			first.postgres_password,
		);
	} finally {
		rmSync(directory, { recursive: true });
	}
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
