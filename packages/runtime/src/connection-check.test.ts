import {
	check_connection,
	parse_seal_public_key,
	seal_public_key,
	seal_secret,
	seal_secret_for_master_key,
	secret_context,
} from '@werkerai/connections';
import {
	read_connection,
	save_connection_check,
	type Db,
	type ManagedConnection,
} from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	check_stored_connection,
	start_connection_checks,
} from './connection-check.ts';

vi.mock('@werkerai/connections', async (original) => ({
	...(await original<typeof import('@werkerai/connections')>()),
	check_connection: vi.fn(),
}));

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	read_connection: vi.fn(),
	save_connection_check: vi.fn(),
}));

const workspace = '00000000-0000-4000-8000-00000000000a';
const id = '00000000-0000-4000-8000-000000000001';
const master_key = Buffer.alloc(32, 7);
const stored_key = 'stored-synthetic-key';
const context = secret_context(workspace, 'secret-id');

const saved: ManagedConnection = {
	id,
	adapter: 'http',
	name: 'Example',
	base_url: 'https://example.test',
	config: { auth: 'bearer' },
	secret_id: 'secret-id',
	sealed: seal_secret_for_master_key(
		parse_seal_public_key(seal_public_key(master_key)),
		stored_key,
		context,
	),
	revision: 4,
};

let notify: (payload: string | undefined) => void = () => {};

// Only `listen` is used; database functions are mocked.
const unused = (): never => {
	throw new Error('connection checks do not call this');
};

const db: Db = {
	query: unused,
	with_workspace: unused,
	with_user: unused,
	close: unused,
	async listen(_channel: string, handler: typeof notify) {
		notify = handler;

		return () => {};
	},
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(read_connection).mockResolvedValue(saved);
	vi.mocked(check_connection).mockResolvedValue({
		ok: true,
		message: 'Connected.',
	});
});

test('checks with the credential the web app sealed and records the revision', async () => {
	const result = await check_stored_connection(
		db,
		master_key,
		workspace,
		id,
	);

	expect(result).toEqual({ ok: true, message: 'Connected.' });
	expect(check_connection).toHaveBeenCalledWith(
		expect.objectContaining({ adapter: 'http', key: stored_key }),
	);
	expect(save_connection_check).toHaveBeenCalledWith(
		db,
		workspace,
		id,
		4,
		result,
	);
});

test('credentials sealed directly with the master key still check', async () => {
	vi.mocked(read_connection).mockResolvedValue({
		...saved,
		sealed: seal_secret(master_key, stored_key, context),
	});
	await check_stored_connection(db, master_key, workspace, id);
	expect(check_connection).toHaveBeenCalledWith(
		expect.objectContaining({ key: stored_key }),
	);
});

test('a failing adapter records a safe message, never the credential', async () => {
	vi.mocked(check_connection).mockRejectedValue(
		new Error(`request header ${stored_key}`),
	);

	const result = await check_stored_connection(
		db,
		master_key,
		workspace,
		id,
	);

	expect(result?.ok).toBe(false);
	expect(JSON.stringify(result)).not.toContain(stored_key);
	expect(save_connection_check).toHaveBeenCalledWith(
		db,
		workspace,
		id,
		4,
		result,
	);
});

test('an unreadable stored credential is recorded without a network check', async () => {
	vi.mocked(read_connection).mockResolvedValue({
		...saved,
		sealed: 'invalid',
	});

	const result = await check_stored_connection(
		db,
		master_key,
		workspace,
		id,
	);

	expect(result?.ok).toBe(false);
	expect(result?.message).toContain('could not be opened');
	expect(check_connection).not.toHaveBeenCalled();
});

test('a removed connection is skipped', async () => {
	vi.mocked(read_connection).mockResolvedValue(undefined);
	await expect(
		check_stored_connection(db, master_key, workspace, id),
	).resolves.toBeUndefined();
	expect(save_connection_check).not.toHaveBeenCalled();
});

test('a request names its workspace and connection; anything else is ignored', async () => {
	await start_connection_checks(db, master_key);

	for (const payload of [
		undefined,
		'',
		id,
		`${workspace}:nope`,
		'a:b',
	]) {
		notify(payload);
	}

	expect(read_connection).not.toHaveBeenCalled();
	notify(`${workspace}:${id}`);
	await vi.waitFor(() =>
		expect(save_connection_check).toHaveBeenCalled(),
	);
	expect(read_connection).toHaveBeenCalledWith(db, workspace, id);
});
