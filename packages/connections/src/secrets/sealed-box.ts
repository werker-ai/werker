import {
	createCipheriv,
	createDecipheriv,
	createPrivateKey,
	createPublicKey,
	diffieHellman,
	generateKeyPairSync,
	hkdfSync,
	randomBytes,
	type KeyObject,
} from 'node:crypto';
import { open_secret as open_with_master_key } from './secrets.ts';

/**
 * Sealing for a process that must store credentials it can never read
 * back: the web app encrypts to the install's public key, and only a
 * holder of the master key (the worker) can derive the private key.
 *
 * Sealed value: `v2:` + base64 of ephemeral public key (32 bytes), IV
 * (12), GCM tag (16) and ciphertext. X25519, HKDF-SHA256, AES-256-GCM.
 */
const sealed_version = 'v2';
const key_bytes = 32;
const iv_bytes = 12;
const tag_bytes = 16;

// DER wrappers around a raw X25519 key (RFC 8410).
const pkcs8_prefix = Buffer.from(
	'302e020100300506032b656e04220420',
	'hex',
);

const spki_prefix = Buffer.from('302a300506032b656e032100', 'hex');

type Context = Parameters<typeof open_with_master_key>[2];

const context_bytes = (context: Context) =>
	Buffer.from(String(context), 'utf8');

function private_key(master_key: Buffer) {
	const seed = Buffer.from(
		hkdfSync(
			'sha256',
			master_key,
			Buffer.alloc(0),
			'werker sealed box private key',
			key_bytes,
		),
	);

	return createPrivateKey({
		key: Buffer.concat([pkcs8_prefix, seed]),
		format: 'der',
		type: 'pkcs8',
	});
}

function public_key(raw: Buffer) {
	return createPublicKey({
		key: Buffer.concat([spki_prefix, raw]),
		format: 'der',
		type: 'spki',
	});
}

const raw_public_key = (key: KeyObject) =>
	key.export({ format: 'der', type: 'spki' }).subarray(-key_bytes);

function message_key(
	shared: Buffer,
	ephemeral: Buffer,
	recipient: Buffer,
) {
	return Buffer.from(
		hkdfSync(
			'sha256',
			shared,
			Buffer.concat([ephemeral, recipient]),
			'werker sealed box message key',
			key_bytes,
		),
	);
}

/** The install's public sealing key, base64: safe to give the web app. */
export function seal_public_key(master_key: Buffer) {
	return raw_public_key(
		createPublicKey(private_key(master_key)),
	).toString('base64');
}

/** Decodes a public sealing key (`WERKER_SEAL_PUBLIC_KEY`). */
export function parse_seal_public_key(encoded: string | undefined) {
	const key = Buffer.from(encoded ?? '', 'base64');

	if (key.length !== key_bytes) {
		throw new Error(
			'WERKER_SEAL_PUBLIC_KEY must be 32 bytes, base64-encoded',
		);
	}

	return key;
}

/** Encrypts a secret that only the master key's holder can open. */
export function seal_secret_for_master_key(
	recipient: Buffer,
	plaintext: string,
	context: Context,
) {
	const ephemeral = generateKeyPairSync('x25519');
	const ephemeral_public = raw_public_key(ephemeral.publicKey);

	const shared = diffieHellman({
		privateKey: ephemeral.privateKey,
		publicKey: public_key(recipient),
	});

	const iv = randomBytes(iv_bytes);

	const cipher = createCipheriv(
		'aes-256-gcm',
		message_key(shared, ephemeral_public, recipient),
		iv,
	);

	cipher.setAAD(context_bytes(context));

	const ciphertext = Buffer.concat([
		cipher.update(plaintext, 'utf8'),
		cipher.final(),
	]);

	return `${sealed_version}:${Buffer.concat([ephemeral_public, iv, cipher.getAuthTag(), ciphertext]).toString('base64')}`;
}

/**
 * Decrypts a sealed secret of either format: one the web app sealed to
 * the public key, or one sealed directly with the master key. Throws
 * if the key or context is wrong.
 */
export function open_secret(
	master_key: Buffer,
	sealed: string,
	context: Context,
) {
	if (!sealed.startsWith(`${sealed_version}:`)) {
		return open_with_master_key(master_key, sealed, context);
	}

	const payload = Buffer.from(
		sealed.slice(sealed_version.length + 1),
		'base64',
	);

	if (payload.length < key_bytes + iv_bytes + tag_bytes) {
		throw new Error('Unsupported sealed secret format');
	}

	const ephemeral_public = payload.subarray(0, key_bytes);
	const iv = payload.subarray(key_bytes, key_bytes + iv_bytes);

	const tag = payload.subarray(
		key_bytes + iv_bytes,
		key_bytes + iv_bytes + tag_bytes,
	);

	const recipient = private_key(master_key);

	const shared = diffieHellman({
		privateKey: recipient,
		publicKey: public_key(ephemeral_public),
	});

	const decipher = createDecipheriv(
		'aes-256-gcm',
		message_key(
			shared,
			ephemeral_public,
			raw_public_key(createPublicKey(recipient)),
		),
		iv,
	);

	decipher.setAAD(context_bytes(context));
	decipher.setAuthTag(tag);

	return Buffer.concat([
		decipher.update(
			payload.subarray(key_bytes + iv_bytes + tag_bytes),
		),
		decipher.final(),
	]).toString('utf8');
}
