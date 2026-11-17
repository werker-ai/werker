import {
	check_connection,
	open_secret,
	seal_secret,
	secret_context,
	validate_connection_setup,
} from '@werkerai/connections';
import {
	insert_connection,
	read_connection,
	remove_connection,
	save_connection_check,
	update_connection,
	type Db,
	type ManagedConnection,
} from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	check_tenant_connection,
	remove_tenant_connection,
	save_tenant_connection,
} from './managed-connections.ts';

vi.mock('@werkerai/connections', async (original) => ({
	...(await original<typeof import('@werkerai/connections')>()),
	check_connection: vi.fn(),
	validate_connection_setup: vi.fn(),
}));

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	insert_connection: vi.fn(),
	read_connection: vi.fn(),
	remove_connection: vi.fn(),
	save_connection_check: vi.fn(),
	update_connection: vi.fn(),
}));

// SAFETY: all database operations are mocked; the placeholder is never used.
const db = {} as Db;
const tenant = 'tenant';
const id = '00000000-0000-4000-8000-000000000001';
const master_key = Buffer.alloc(32, 7);
const old_key = 'old-synthetic-key';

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
		secret_context(tenant, 'secret-id'),
	),
	revision: 4,
};

const setup = {
	adapter: 'http',
	name: 'Example',
	base_url: 'https://example.test',
	config: { auth: 'bearer' as const },
};

beforeEach(() => {
	vi.resetAllMocks();
	vi.mocked(read_connection).mockResolvedValue(saved);
	vi.mocked(check_connection).mockResolvedValue({
		ok: true,
		message: 'Connected.',
	});
	vi.mocked(insert_connection).mockResolvedValue(id);
	vi.mocked(update_connection).mockResolvedValue(id);
});

test('tests before inserting and only sends sealed credentials to the database', async () => {
	await expect(
		save_tenant_connection(
			db,
			tenant,
			{ ...setup, key: 'new-key' },
			master_key,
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
			secret_context(tenant, stored.secret!.id),
		),
	).toBe('new-key');
});

test('reconnect without a new key checks and retains the existing secret', async () => {
	await save_tenant_connection(
		db,
		tenant,
		{ ...setup, id },
		master_key,
	);
	expect(check_connection).toHaveBeenCalledWith(
		expect.objectContaining({ key: old_key }),
	);
	expect(update_connection).toHaveBeenCalledWith(
		db,
		tenant,
		id,
		4,
		expect.objectContaining({ secret: undefined }),
	);
});

test('replacement stores a new encrypted credential only after a successful check', async () => {
	await save_tenant_connection(
		db,
		tenant,
		{ ...setup, id, key: 'replacement-key' },
		master_key,
	);
	const stored = vi.mocked(update_connection).mock.calls[0]![4];
	expect(stored.secret?.id).not.toBe(saved.secret_id);
	expect(
		open_secret(
			master_key,
			stored.secret!.sealed,
			secret_context(tenant, stored.secret!.id),
		),
	).toBe('replacement-key');
	expect(
		vi.mocked(check_connection).mock.invocationCallOrder[0],
	).toBeLessThan(
		vi.mocked(update_connection).mock.invocationCallOrder[0]!,
	);
});

test('reconnect cannot change the adapter of existing run and capability references', async () => {
	await expect(
		save_tenant_connection(
			db,
			tenant,
			{ ...setup, id, adapter: 'github' },
			master_key,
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
		save_tenant_connection(
			db,
			tenant,
			{ ...setup, id, key: 'bad-key' },
			master_key,
		),
	).rejects.toThrow('Authentication failed.');
	expect(update_connection).not.toHaveBeenCalled();
	expect(insert_connection).not.toHaveBeenCalled();
	expect(save_connection_check).not.toHaveBeenCalled();
});

test('auth none removes credentials rather than retaining them', async () => {
	await save_tenant_connection(
		db,
		tenant,
		{ ...setup, id, config: { auth: 'none' } },
		master_key,
	);
	expect(check_connection).toHaveBeenCalledWith(
		expect.objectContaining({ key: undefined }),
	);
	expect(update_connection).toHaveBeenCalledWith(
		db,
		tenant,
		id,
		4,
		expect.objectContaining({ secret: null }),
	);
});

test('unknown or cross-tenant IDs cannot access a credential or make a network check', async () => {
	vi.mocked(read_connection).mockResolvedValue(undefined);
	await expect(
		save_tenant_connection(db, tenant, { ...setup, id }, master_key),
	).rejects.toThrow('Unknown connection.');
	await expect(
		check_tenant_connection(db, tenant, 'not-an-id', master_key),
	).rejects.toThrow('Unknown connection.');
	expect(check_connection).not.toHaveBeenCalled();
});

test('explicit checks record safe failure metadata against the checked revision', async () => {
	vi.mocked(check_connection).mockRejectedValue(
		new Error('request header old-synthetic-key'),
	);

	const result = await check_tenant_connection(
		db,
		tenant,
		id,
		master_key,
	);

	expect(result.ok).toBe(false);
	expect(JSON.stringify(result)).not.toContain(old_key);
	expect(save_connection_check).toHaveBeenCalledWith(
		db,
		tenant,
		id,
		4,
		result,
	);
});

test('unreadable stored secrets give safe errors and can be replaced', async () => {
	vi.mocked(read_connection).mockResolvedValue({
		...saved,
		sealed: 'invalid',
	});

	const result = await check_tenant_connection(
		db,
		tenant,
		id,
		master_key,
	);

	expect(result.ok).toBe(false);
	expect(check_connection).not.toHaveBeenCalled();
	await expect(
		save_tenant_connection(
			db,
			tenant,
			{ ...setup, id, key: 'replacement' },
			master_key,
		),
	).resolves.toBe(id);
});

test('disconnect validates the ID and delegates within the tenant scope', async () => {
	await expect(
		remove_tenant_connection(db, tenant, 'invalid'),
	).rejects.toThrow('Unknown connection.');
	expect(remove_connection).not.toHaveBeenCalled();
	await remove_tenant_connection(db, tenant, id);
	expect(remove_connection).toHaveBeenCalledWith(db, tenant, id);
});

test('validation failure never reaches adapters or persistence', async () => {
	vi.mocked(validate_connection_setup).mockImplementation(() => {
		throw new TypeError('Invalid settings.');
	});
	await expect(
		save_tenant_connection(
			db,
			tenant,
			{ ...setup, key: 'synthetic' },
			master_key,
		),
	).rejects.toThrow('Invalid settings.');
	expect(check_connection).not.toHaveBeenCalled();
	expect(insert_connection).not.toHaveBeenCalled();
});
