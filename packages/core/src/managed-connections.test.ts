import {
	check_connection,
	open_secret,
	parse_seal_public_key,
	seal_public_key,
	seal_secret,
	secret_context,
	validate_connection_setup,
} from '@werkerai/connections';
import {
	insert_connection,
	list_capability_bindings,
	list_connections,
	read_connection,
	read_connection_check,
	remove_connection,
	request_connection_check,
	update_connection,
	upsert_capability_binding,
	type Db,
	type ManagedConnection,
} from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	check_workspace_connection,
	remove_workspace_connection,
	save_workspace_connection,
} from './managed-connections.ts';

vi.mock('@werkerai/connections', async (original) => ({
	...(await original<typeof import('@werkerai/connections')>()),
	check_connection: vi.fn(),
	validate_connection_setup: vi.fn(),
}));

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	insert_connection: vi.fn(),
	list_capability_bindings: vi.fn(),
	list_connections: vi.fn(),
	read_connection: vi.fn(),
	read_connection_check: vi.fn(),
	remove_connection: vi.fn(),
	request_connection_check: vi.fn(),
	update_connection: vi.fn(),
	upsert_capability_binding: vi.fn(),
}));

// SAFETY: all database operations are mocked; the placeholder is never used.
const db = {} as Db;
const workspace = 'workspace';
const id = '00000000-0000-4000-8000-000000000001';

// The worker's key. The functions under test only ever get `seal_key`.
const master_key = Buffer.alloc(32, 7);
const seal_key = parse_seal_public_key(seal_public_key(master_key));
const old_key = 'old-synthetic-key';
const wait = { timeout_ms: 200, poll_ms: 1 };

const saved: ManagedConnection = {
	id,
	adapter: 'http',
	name: 'Example',
	base_url: 'https://example.test',
	config: { auth: 'bearer' },
	secret_id: 'secret-id',
	sealed: seal_secret(
		master_key,
		old_key,
		secret_context(workspace, 'secret-id'),
	),
	revision: 4,
};

const setup = {
	adapter: 'http',
	name: 'Example',
	base_url: 'https://example.test',
	config: { auth: 'bearer' as const },
};

const unchecked = {
	revision: 4,
	checked_at: 'before',
	check_error: null,
};

/** A worker answers the next check request with this error, or success. */
function worker_answers(check_error: string | null) {
	vi.mocked(read_connection_check)
		.mockResolvedValueOnce(unchecked)
		.mockResolvedValue({
			...unchecked,
			checked_at: 'after',
			check_error,
		});
}

beforeEach(() => {
	vi.resetAllMocks();
	vi.mocked(read_connection).mockResolvedValue(saved);
	vi.mocked(read_connection_check).mockResolvedValue(unchecked);
	vi.mocked(check_connection).mockResolvedValue({
		ok: true,
		message: 'Connected.',
	});
	vi.mocked(insert_connection).mockResolvedValue(id);
	vi.mocked(update_connection).mockResolvedValue(id);
	vi.mocked(list_capability_bindings).mockResolvedValue([]);
});

test('tests before inserting and only sends sealed credentials to the database', async () => {
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, key: 'new-key' },
			seal_key,
		),
	).resolves.toBe(id);
	expect(validate_connection_setup).toHaveBeenCalledWith(
		expect.objectContaining({ key: 'new-key' }),
	);
	expect(check_connection).toHaveBeenCalledWith(
		expect.objectContaining({ key: 'new-key' }),
	);
	const stored = vi.mocked(insert_connection).mock.calls[0]![2];
	expect(JSON.stringify(stored)).not.toContain('new-key');
	expect(stored.checked).toBe(true);
	expect(
		open_secret(
			master_key,
			stored.secret!.sealed,
			secret_context(workspace, stored.secret!.id),
		),
	).toBe('new-key');
});

test('a stored credential cannot be opened with the key the web app holds', async () => {
	await save_workspace_connection(
		db,
		workspace,
		{ ...setup, key: 'new-key' },
		seal_key,
	);
	const stored = vi.mocked(insert_connection).mock.calls[0]![2];

	expect(() =>
		open_secret(
			seal_key,
			stored.secret!.sealed,
			secret_context(workspace, stored.secret!.id),
		),
	).toThrow();
});

test('an edit that keeps the credential saves, then has a worker check it', async () => {
	worker_answers(null);
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, id },
			seal_key,
			wait,
		),
	).resolves.toBe(id);
	// The web app has no way to open the stored credential.
	expect(check_connection).not.toHaveBeenCalled();
	expect(update_connection).toHaveBeenCalledWith(
		db,
		workspace,
		id,
		4,
		expect.objectContaining({ secret: undefined }),
	);
	expect(request_connection_check).toHaveBeenCalledWith(
		db,
		workspace,
		id,
	);
	expect(
		vi.mocked(update_connection).mock.invocationCallOrder[0],
	).toBeLessThan(
		vi.mocked(request_connection_check).mock.invocationCallOrder[0]!,
	);
});

test('an edit that keeps the credential reports a failed worker check', async () => {
	worker_answers('Authentication failed.');
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, id },
			seal_key,
			wait,
		),
	).rejects.toThrow(
		'Saved, but its check failed. Authentication failed.',
	);
	expect(update_connection).toHaveBeenCalled();
});

test('replacement stores a new encrypted credential only after a successful check', async () => {
	await save_workspace_connection(
		db,
		workspace,
		{ ...setup, id, key: 'replacement-key' },
		seal_key,
	);
	const stored = vi.mocked(update_connection).mock.calls[0]![4];
	expect(stored.secret?.id).not.toBe(saved.secret_id);
	expect(
		open_secret(
			master_key,
			stored.secret!.sealed,
			secret_context(workspace, stored.secret!.id),
		),
	).toBe('replacement-key');
	expect(
		vi.mocked(check_connection).mock.invocationCallOrder[0],
	).toBeLessThan(
		vi.mocked(update_connection).mock.invocationCallOrder[0]!,
	);
	expect(request_connection_check).not.toHaveBeenCalled();
});

test('reconnect cannot change the adapter of existing run and capability references', async () => {
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, id, adapter: 'github' },
			seal_key,
		),
	).rejects.toThrow('adapter cannot be changed');
	expect(check_connection).not.toHaveBeenCalled();
	expect(update_connection).not.toHaveBeenCalled();
});

test('failed replacement leaves the old connection and its check metadata unchanged', async () => {
	vi.mocked(check_connection).mockResolvedValue({
		ok: false,
		message: 'Authentication failed.',
	});
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, id, key: 'bad-key' },
			seal_key,
		),
	).rejects.toThrow('Authentication failed.');
	expect(update_connection).not.toHaveBeenCalled();
	expect(insert_connection).not.toHaveBeenCalled();
	expect(request_connection_check).not.toHaveBeenCalled();
});

test('auth none removes credentials rather than retaining them', async () => {
	await save_workspace_connection(
		db,
		workspace,
		{ ...setup, id, config: { auth: 'none' } },
		seal_key,
	);
	expect(check_connection).toHaveBeenCalledWith(
		expect.objectContaining({ key: undefined }),
	);
	expect(update_connection).toHaveBeenCalledWith(
		db,
		workspace,
		id,
		4,
		expect.objectContaining({ secret: null }),
	);
});

test('unknown or cross-workspace IDs cannot reach a credential or ask for a check', async () => {
	vi.mocked(read_connection).mockResolvedValue(undefined);
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, id },
			seal_key,
		),
	).rejects.toThrow('Unknown connection.');
	await expect(
		check_workspace_connection(db, workspace, 'not-an-id'),
	).rejects.toThrow('Unknown connection.');
	await expect(
		check_workspace_connection(db, workspace, id),
	).rejects.toThrow('Unknown connection.');
	expect(check_connection).not.toHaveBeenCalled();
	expect(request_connection_check).not.toHaveBeenCalled();
});

test('an explicit check is run by a worker and returns what it recorded', async () => {
	worker_answers(null);
	await expect(
		check_workspace_connection(db, workspace, id, wait),
	).resolves.toEqual({
		ok: true,
		message: 'Connection check succeeded.',
	});
	expect(request_connection_check).toHaveBeenCalledWith(
		db,
		workspace,
		id,
	);
	expect(check_connection).not.toHaveBeenCalled();

	worker_answers('Authentication failed.');
	await expect(
		check_workspace_connection(db, workspace, id, wait),
	).resolves.toEqual({
		ok: false,
		message: 'Authentication failed.',
	});
});

test('an explicit check says so when no worker answers', async () => {
	const result = await check_workspace_connection(db, workspace, id, {
		timeout_ms: 20,
		poll_ms: 1,
	});

	expect(result.ok).toBe(false);
	expect(result.message).toContain('No worker answered');
});

test('a check of a connection that changes meanwhile is refused', async () => {
	vi.mocked(read_connection_check)
		.mockResolvedValueOnce(unchecked)
		.mockResolvedValue({ ...unchecked, revision: 5 });
	await expect(
		check_workspace_connection(db, workspace, id, wait),
	).rejects.toThrow('Connection changed or was removed.');
});

test('the first connection with a classifier model is bound to classify@1', async () => {
	vi.mocked(list_connections).mockResolvedValue([
		// SAFETY: bind_capability reads only the ID and adapter.
		{ id, adapter: 'openai' } as Awaited<
			ReturnType<typeof list_connections>
		>[number],
	]);
	await save_workspace_connection(
		db,
		workspace,
		{ adapter: 'openai', name: 'OpenAI', key: 'synthetic' },
		seal_key,
	);
	expect(upsert_capability_binding).toHaveBeenCalledWith(
		db,
		workspace,
		expect.objectContaining({
			name: 'classify',
			version: '1',
			connection_id: id,
		}),
	);
});

test('an existing classifier binding is kept, and other adapters bind nothing', async () => {
	vi.mocked(list_capability_bindings).mockResolvedValue([
		// SAFETY: bind_default_classifier reads only the name and version.
		{ name: 'classify', version: '1' } as Awaited<
			ReturnType<typeof list_capability_bindings>
		>[number],
	]);
	await save_workspace_connection(
		db,
		workspace,
		{ adapter: 'openai', name: 'OpenAI', key: 'synthetic' },
		seal_key,
	);
	await save_workspace_connection(
		db,
		workspace,
		{ ...setup, key: 'synthetic' },
		seal_key,
	);
	expect(upsert_capability_binding).not.toHaveBeenCalled();
});

test('disconnect validates the ID and delegates within the workspace scope', async () => {
	await expect(
		remove_workspace_connection(db, workspace, 'invalid'),
	).rejects.toThrow('Unknown connection.');
	expect(remove_connection).not.toHaveBeenCalled();
	await remove_workspace_connection(db, workspace, id);
	expect(remove_connection).toHaveBeenCalledWith(db, workspace, id);
});

test('validation failure never reaches adapters or persistence', async () => {
	vi.mocked(validate_connection_setup).mockImplementation(() => {
		throw new TypeError('Invalid settings.');
	});
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, key: 'synthetic' },
			seal_key,
		),
	).rejects.toThrow('Invalid settings.');
	expect(check_connection).not.toHaveBeenCalled();
	expect(insert_connection).not.toHaveBeenCalled();
});

test('a new connection is stored trimmed and checked, with exactly these fields', async () => {
	await save_workspace_connection(
		db,
		workspace,
		{
			adapter: 'http',
			name: '  Example  ',
			base_url: ' https://example.test ',
			key: ' new-key ',
		},
		seal_key,
	);

	const checked = {
		adapter: 'http',
		name: 'Example',
		base_url: 'https://example.test',
		config: {},
		key: 'new-key',
	};

	expect(validate_connection_setup).toHaveBeenCalledWith(checked);
	expect(check_connection).toHaveBeenCalledWith(checked);
	expect(read_connection).not.toHaveBeenCalled();
	expect(insert_connection).toHaveBeenCalledWith(db, workspace, {
		adapter: 'http',
		name: 'Example',
		base_url: 'https://example.test',
		config: {},
		checked: true,
		secret: { id: expect.any(String), sealed: expect.anything() },
	});
	expect(update_connection).not.toHaveBeenCalled();
	expect(
		vi.mocked(validate_connection_setup).mock.invocationCallOrder[0],
	).toBeLessThan(
		vi.mocked(check_connection).mock.invocationCallOrder[0]!,
	);
	expect(
		vi.mocked(check_connection).mock.invocationCallOrder[0],
	).toBeLessThan(
		vi.mocked(insert_connection).mock.invocationCallOrder[0]!,
	);
});

test('a new connection with no authentication or no endpoint stores neither', async () => {
	await save_workspace_connection(
		db,
		workspace,
		{
			adapter: 'http',
			name: 'Open',
			base_url: 'https://example.test',
			key: 'unused',
			config: { auth: 'none' },
		},
		seal_key,
	);
	await save_workspace_connection(
		db,
		workspace,
		{ adapter: 'github', name: 'GitHub', key: 'synthetic' },
		seal_key,
	);

	const [open, github] = vi
		.mocked(insert_connection)
		.mock.calls.map((call) => call[2]);

	expect(open).toMatchObject({
		config: { auth: 'none' },
		secret: null,
	});
	expect(github).toMatchObject({ base_url: null, config: {} });
});

test('an edit that keeps the credential keeps the saved configuration unless it gives one', async () => {
	worker_answers(null);
	await save_workspace_connection(
		db,
		workspace,
		{ adapter: 'http', name: ' Renamed ', id },
		seal_key,
		wait,
	);

	expect(validate_connection_setup).toHaveBeenCalledWith({
		adapter: 'http',
		name: 'Renamed',
		id,
		base_url: undefined,
		config: { auth: 'bearer' },
		key: undefined,
	});
	expect(vi.mocked(update_connection).mock.calls).toEqual([
		[
			db,
			workspace,
			id,
			4,
			{
				name: 'Renamed',
				base_url: null,
				config: { auth: 'bearer' },
				secret: undefined,
			},
		],
	]);
	expect(insert_connection).not.toHaveBeenCalled();
});

test('a replaced credential is stored with exactly these fields, and no classifier is bound', async () => {
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, id, key: 'replacement-key' },
			seal_key,
		),
	).resolves.toBe(id);

	expect(vi.mocked(update_connection).mock.calls).toEqual([
		[
			db,
			workspace,
			id,
			4,
			{
				name: 'Example',
				base_url: 'https://example.test',
				config: { auth: 'bearer' },
				secret: { id: expect.any(String), sealed: expect.anything() },
			},
		],
	]);
	expect(insert_connection).not.toHaveBeenCalled();
	expect(list_capability_bindings).not.toHaveBeenCalled();
});

test('a check that throws saves nothing and says only that the check failed', async () => {
	vi.mocked(check_connection).mockRejectedValue(
		new Error('authorization: Bearer new-key'),
	);
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, key: 'new-key' },
			seal_key,
		),
	).rejects.toThrow(
		new TypeError(
			'Connection check failed. Check its settings and try again.',
		),
	);
	expect(insert_connection).not.toHaveBeenCalled();
});

test('a classifier that cannot be bound is logged and the connection is still saved', async () => {
	const logged = vi
		.spyOn(console, 'error')
		.mockImplementation(() => {});

	vi.mocked(list_capability_bindings).mockRejectedValue(
		new Error('no database'),
	);
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ adapter: 'openai', name: 'OpenAI', key: 'synthetic' },
			seal_key,
		),
	).resolves.toBe(id);
	expect(logged.mock.calls).toEqual([
		['default classifier not bound: no database'],
	]);
	expect(
		vi.mocked(insert_connection).mock.invocationCallOrder[0],
	).toBeLessThan(
		vi.mocked(list_capability_bindings).mock.invocationCallOrder[0]!,
	);
	logged.mockRestore();
});

test('an edit that keeps the credential fails without saving when the settings are invalid', async () => {
	vi.mocked(validate_connection_setup).mockImplementation(() => {
		throw new TypeError('Invalid settings.');
	});
	await expect(
		save_workspace_connection(
			db,
			workspace,
			{ ...setup, id },
			seal_key,
		),
	).rejects.toThrow('Invalid settings.');
	expect(update_connection).not.toHaveBeenCalled();
	expect(request_connection_check).not.toHaveBeenCalled();
});
