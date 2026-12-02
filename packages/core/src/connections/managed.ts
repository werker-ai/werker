import {
	check_connection,
	seal_secret_for_master_key,
	secret_context,
	validate_connection_setup,
} from '@werkerai/connections';
import {
	insert_connection,
	read_connection,
	read_connection_check,
	remove_connection,
	request_connection_check,
	update_connection,
} from '@werkerai/db';
import type {
	ConnectionCheck,
	ConnectionConfig,
	ManagedConnectionInput,
} from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { bind_default_classifier } from './connections.ts';
import type { Database } from '../database.ts';
import { is_id } from '../ids.ts';

/** How long to wait for a worker to check, and how often to look. */
export type CheckWait = { timeout_ms?: number; poll_ms?: number };

async function require_connection(
	db: Database,
	workspace_id: string,
	id: string,
) {
	if (!is_id(id)) throw new TypeError('Unknown connection.');
	const connection = await read_connection(db, workspace_id, id);

	if (!connection) throw new TypeError('Unknown connection.');

	return connection;
}

/** What a save writes of a connection's settings, besides its credential. */
type Settings = {
	name: string;
	base_url: string | null;
	config: ConnectionConfig;
};

/**
 * Saves an edit that keeps the stored credential, then has a worker
 * check it. Throws when the check fails; the edit stays saved.
 */
async function save_keeping_credential(
	db: Database,
	workspace_id: string,
	existing: { id: string; revision: number },
	settings: Settings,
	wait: CheckWait | undefined,
) {
	await update_connection(
		db,
		workspace_id,
		existing.id,
		existing.revision,
		{ ...settings, secret: undefined },
	);

	const result = await await_worker_check(
		db,
		workspace_id,
		existing.id,
		wait,
	);

	if (!result.ok)
		throw new TypeError(
			`Saved, but its check failed. ${result.message}`,
		);

	return existing.id;
}

/** The credential sealed for the worker under a new ID; null for none. */
export function sealed_secret(
	seal_key: Buffer,
	workspace_id: string,
	key: string | undefined,
) {
	const secret_id = randomUUID();

	return key
		? {
				id: secret_id,
				sealed: seal_secret_for_master_key(
					seal_key,
					key,
					secret_context(workspace_id, secret_id),
				),
			}
		: null;
}

/**
 * Stores a new, checked connection and binds it as the workspace's
 * classifier when the workspace has none.
 */
async function insert_checked(
	db: Database,
	workspace_id: string,
	adapter: string,
	settings: Settings,
	secret: ReturnType<typeof sealed_secret>,
) {
	const id = await insert_connection(db, workspace_id, {
		adapter,
		...settings,
		checked: true,
		secret,
	});

	// The connection is saved either way; a classifier can be bound later.
	await bind_default_classifier(db, workspace_id, {
		id,
		adapter,
	}).catch((cause: unknown) =>
		console.error(
			`default classifier not bound: ${cause instanceof Error ? cause.message : String(cause)}`,
		),
	);

	return id;
}

/**
 * Saves a connection. These functions run in the web app, which holds
 * only the public sealing key: it can store a credential but never open
 * one.
 *
 * A credential given here is checked before saving, and a failed check
 * saves nothing. An edit that keeps the stored credential is saved
 * first and then checked by a worker, because only a worker can open
 * it; a failed check is reported and recorded on the connection.
 */
export async function save_workspace_connection(
	db: Database,
	workspace_id: string,
	input: ManagedConnectionInput,
	seal_key: Buffer,
	wait?: CheckWait,
): Promise<string> {
	const existing =
		input.id === undefined
			? undefined
			: await require_connection(db, workspace_id, input.id);

	if (existing && existing.adapter !== input.adapter)
		throw new TypeError(
			'A connection’s adapter cannot be changed. Create a new connection instead.',
		);

	const config = input.config ?? existing?.config ?? {};
	const key = config.auth === 'none' ? undefined : input.key?.trim();

	const keeps_credential =
		existing !== undefined &&
		input.key === undefined &&
		config.auth !== 'none';

	const setup = {
		...input,
		name: input.name.trim(),
		base_url: input.base_url?.trim(),
		config,
		key,
	};

	validate_connection_setup(setup);

	const settings = {
		name: setup.name,
		base_url: setup.base_url ?? null,
		config,
	};

	if (keeps_credential)
		return save_keeping_credential(
			db,
			workspace_id,
			existing,
			settings,
			wait,
		);

	const result = await safe_check(setup);

	if (!result.ok) throw new TypeError(result.message);

	const secret = sealed_secret(seal_key, workspace_id, key);

	if (!existing)
		return insert_checked(
			db,
			workspace_id,
			setup.adapter,
			settings,
			secret,
		);

	return update_connection(
		db,
		workspace_id,
		existing.id,
		existing.revision,
		{ ...settings, secret },
	);
}

export async function remove_workspace_connection(
	db: Database,
	workspace_id: string,
	id: string,
): Promise<void> {
	if (!is_id(id)) throw new TypeError('Unknown connection.');
	await remove_connection(db, workspace_id, id);
}

async function safe_check(
	setup: Parameters<typeof check_connection>[0],
): Promise<ConnectionCheck> {
	try {
		return await check_connection(setup);
	} catch {
		// Even a transport/adapter exception must not expose headers or keys.
		return {
			ok: false,
			message:
				'Connection check failed. Check its settings and try again.',
		};
	}
}

/**
 * Asks a worker to check the connection with its stored credential and
 * waits for the recorded result. The check runs in the worker, so the
 * web app never needs the master key.
 */
async function await_worker_check(
	db: Database,
	workspace_id: string,
	id: string,
	wait: CheckWait = {},
): Promise<ConnectionCheck> {
	const timeout_ms = wait.timeout_ms ?? 25_000;
	const poll_ms = wait.poll_ms ?? 300;
	const before = await read_connection_check(db, workspace_id, id);

	if (!before) throw new TypeError('Unknown connection.');

	await request_connection_check(db, workspace_id, id);
	const deadline = Date.now() + timeout_ms;

	while (Date.now() < deadline) {
		await new Promise((resolve) => setTimeout(resolve, poll_ms));
		const now = await read_connection_check(db, workspace_id, id);

		if (!now || now.revision !== before.revision)
			throw new TypeError(
				'Connection changed or was removed. Reload and try again.',
			);

		if (now.checked_at !== before.checked_at) {
			return now.check_error
				? { ok: false, message: now.check_error }
				: { ok: true, message: 'Connection check succeeded.' };
		}
	}

	return {
		ok: false,
		message:
			'No worker answered the check. Make sure the worker is running, then try again.',
	};
}

/** Tests a saved connection through a worker; see `await_worker_check`. */
export async function check_workspace_connection(
	db: Database,
	workspace_id: string,
	id: string,
	wait?: CheckWait,
): Promise<ConnectionCheck> {
	await require_connection(db, workspace_id, id);

	return await_worker_check(db, workspace_id, id, wait);
}
