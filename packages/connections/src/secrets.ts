import {
	createCipheriv,
	createDecipheriv,
	randomBytes,
} from 'node:crypto';

const sealed_version = 'v1';

/**
 * Decodes the install's master key: 32 random bytes, base64. Generate
 * one with `openssl rand -base64 32`.
 */
export function parse_master_key(
	encoded: string | undefined,
): Buffer {
	if (!encoded) throw new Error('WERKER_SECRET_KEY is not set');
	const key = Buffer.from(encoded, 'base64');

	if (key.length !== 32) {
		throw new Error(
			'WERKER_SECRET_KEY must be 32 bytes, base64 encoded',
		);
	}

	return key;
}

/**
 * Encrypts a secret with AES-256-GCM. `context` (for example workspace
 * and secret ID) is authenticated but not stored: the sealed value only
 * opens with the same context, so it cannot be moved between workspaces.
 */
export function seal_secret(
	master_key: Buffer,
	plaintext: string,
	context: string,
): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', master_key, iv);
	cipher.setAAD(Buffer.from(context));

	const ciphertext = Buffer.concat([
		cipher.update(plaintext, 'utf8'),
		cipher.final(),
	]);

	const tag = cipher.getAuthTag();

	return `${sealed_version}:${Buffer.concat([iv, tag, ciphertext]).toString('base64')}`;
}

/** Decrypts a sealed secret; throws if the key or context is wrong. */
export function open_secret(
	master_key: Buffer,
	sealed: string,
	context: string,
): string {
	const [version, payload] = sealed.split(':', 2);

	if (version !== sealed_version || !payload) {
		throw new Error('Unsupported sealed secret format');
	}

	const bytes = Buffer.from(payload, 'base64');

	const decipher = createDecipheriv(
		'aes-256-gcm',
		master_key,
		bytes.subarray(0, 12),
	);

	decipher.setAAD(Buffer.from(context));
	decipher.setAuthTag(bytes.subarray(12, 28));

	return Buffer.concat([
		decipher.update(bytes.subarray(28)),
		decipher.final(),
	]).toString('utf8');
}

/** The authenticated context binding a secret to its workspace and ID. */
export function secret_context(
	workspace_id: string,
	secret_id: string,
) {
	return `werker-secret:${workspace_id}:${secret_id}`;
}
