import { randomBytes } from 'node:crypto';
import { expect, test } from 'vitest';
import {
	open_secret,
	parse_seal_public_key,
	seal_public_key,
	seal_secret_for_master_key,
} from './sealed-box.ts';
import { seal_secret, secret_context } from './secrets.ts';

const master_key = Buffer.alloc(32, 7);
const context = secret_context('workspace', 'secret-id');

const recipient = () =>
	parse_seal_public_key(seal_public_key(master_key));

test('a secret sealed to the public key opens only with its master key', () => {
	const sealed = seal_secret_for_master_key(
		recipient(),
		'synthetic-key',
		context,
	);

	expect(sealed.startsWith('v2:')).toBe(true);
	expect(sealed).not.toContain('synthetic-key');
	expect(open_secret(master_key, sealed, context)).toBe(
		'synthetic-key',
	);
	expect(() =>
		open_secret(randomBytes(32), sealed, context),
	).toThrow();
});

test('the public key is stable for a master key and seals differently each time', () => {
	expect(seal_public_key(master_key)).toBe(
		seal_public_key(master_key),
	);
	expect(seal_public_key(master_key)).not.toBe(
		seal_public_key(Buffer.alloc(32, 8)),
	);
	expect(
		seal_secret_for_master_key(recipient(), 'same', context),
	).not.toBe(
		seal_secret_for_master_key(recipient(), 'same', context),
	);
});

test('a sealed secret cannot be moved to another workspace or secret', () => {
	const sealed = seal_secret_for_master_key(
		recipient(),
		'synthetic-key',
		context,
	);

	expect(() =>
		open_secret(
			master_key,
			sealed,
			secret_context('other-workspace', 'secret-id'),
		),
	).toThrow();
});

test('tampered or truncated sealed secrets are refused', () => {
	const sealed = seal_secret_for_master_key(
		recipient(),
		'synthetic-key',
		context,
	);

	const bytes = Buffer.from(sealed.slice(3), 'base64');

	bytes[bytes.length - 1]! ^= 1;
	expect(() =>
		open_secret(
			master_key,
			`v2:${bytes.toString('base64')}`,
			context,
		),
	).toThrow();
	expect(() => open_secret(master_key, 'v2:AAAA', context)).toThrow(
		'Unsupported sealed secret format',
	);
});

test('secrets sealed directly with the master key still open', () => {
	const sealed = seal_secret(master_key, 'older-key', context);

	expect(open_secret(master_key, sealed, context)).toBe('older-key');
});

test('a public key of the wrong length is refused', () => {
	expect(() => parse_seal_public_key(undefined)).toThrow(
		'WERKER_SEAL_PUBLIC_KEY',
	);
	expect(() => parse_seal_public_key('c2hvcnQ=')).toThrow(
		'WERKER_SEAL_PUBLIC_KEY',
	);
});
