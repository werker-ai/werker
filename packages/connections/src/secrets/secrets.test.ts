import {
	open_secret,
	parse_master_key,
	seal_secret,
	secret_context,
} from '@werkerai/connections';
import { randomBytes } from 'node:crypto';
import { expect, test } from 'vitest';

const key = randomBytes(32);
const context = secret_context('workspace-1', 'secret-1');

test('round-trips a secret without storing it in plain text', () => {
	const sealed = seal_secret(key, 'sk-example', context);
	expect(sealed.startsWith('v1:')).toBe(true);
	expect(sealed).not.toContain('sk-example');
	expect(open_secret(key, sealed, context)).toBe('sk-example');
});

test('refuses another workspace, another secret ID or another key', () => {
	const sealed = seal_secret(key, 'sk-example', context);
	expect(() =>
		open_secret(
			key,
			sealed,
			secret_context('workspace-2', 'secret-1'),
		),
	).toThrow();
	expect(() =>
		open_secret(
			key,
			sealed,
			secret_context('workspace-1', 'secret-2'),
		),
	).toThrow();
	expect(() =>
		open_secret(randomBytes(32), sealed, context),
	).toThrow();
});

test('requires a 32-byte base64 master key', () => {
	expect(() => parse_master_key(undefined)).toThrow('not set');
	expect(() => parse_master_key('c2hvcnQ=')).toThrow('32 bytes');
	expect(parse_master_key(key.toString('base64')).length).toBe(32);
});
