import { open_secret, secret_context } from '@werkerai/connections';
import { insert_connection, type Db } from '@werkerai/db';
import { expect, test, vi } from 'vitest';
import { add_provider_connection } from './connections.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	insert_connection: vi.fn(async () => 'connection-id'),
}));

// SAFETY: insert_connection is mocked and never accesses the placeholder.
const db = {} as Db;
const master_key = Buffer.alloc(32, 1);

test('provider connections reject unknown adapters and empty keys', () => {
	expect(() =>
		add_provider_connection(db, 'tenant', {
			adapter: 'unknown',
			key: 'test',
			master_key,
		}),
	).toThrow('Unknown model provider');
	expect(() =>
		add_provider_connection(db, 'tenant', {
			adapter: 'openai',
			key: ' ',
			master_key,
		}),
	).toThrow('empty');
});

test('provider credentials are encrypted before reaching the database', async () => {
	await add_provider_connection(db, 'tenant', {
		adapter: 'openai',
		key: 'test-provider-key',
		master_key,
	});
	const stored = vi.mocked(insert_connection).mock.calls.at(-1)?.[2];
	expect(stored?.adapter).toBe('openai');
	expect(stored?.secret?.sealed).not.toContain('test-provider-key');
	expect(
		open_secret(
			master_key,
			stored!.secret!.sealed,
			secret_context('tenant', stored!.secret!.id),
		),
	).toBe('test-provider-key');
});
