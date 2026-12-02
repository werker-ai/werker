import { expect, test, vi } from 'vitest';
import type { Db, Queryable } from '../client/client.ts';
import {
	insert_connection,
	list_connection_summaries,
	list_service_connections,
	remove_connection,
	save_connection_check,
	update_connection,
} from './connections.ts';
import { save_connection_models } from './models.ts';

function fake_db(responses: unknown[]) {
	const query = vi.fn(
		async (_sql: string, _values?: unknown[]) =>
			responses.shift() ?? { rows: [], rowCount: 1 },
	);

	// The fake implements only the promise/string overload exercised here.
	// @ts-expect-error Unused pg callback and stream overloads are not faked.
	const client_query: Queryable['query'] = query;

	const unused = () => {
		throw new Error('Unexpected database operation');
	};

	const with_workspace = vi.fn<Db['with_workspace']>(
		async (_workspace, fn) => fn({ query: client_query }),
	);

	const db: Db = {
		query: unused,
		// SAFETY: the mock returns the generic callback's result unchanged.
		with_workspace: with_workspace as Db['with_workspace'],
		with_user: unused,
		listen: unused,
		close: unused,
	};

	return { db, query, with_workspace };
}

const input = {
	name: 'Example',
	base_url: 'https://example.test',
	config: { auth: 'bearer' as const },
	secret: { id: 'new-secret', sealed: 'sealed-new' },
};

test('new connections store metadata and sealed secrets in one workspace transaction', async () => {
	const { db, query, with_workspace } = fake_db([
		{ rows: [] },
		{ rows: [{ id: 'connection' }] },
	]);

	await expect(
		insert_connection(db, 'workspace', {
			...input,
			adapter: 'http',
			checked: true,
		}),
	).resolves.toBe('connection');
	expect(with_workspace).toHaveBeenCalledOnce();
	expect(with_workspace.mock.calls[0]![0]).toBe('workspace');
	expect(query.mock.calls[0]![1]).toEqual([
		'new-secret',
		'workspace',
		'sealed-new',
	]);
	expect(query.mock.calls[1]![1]).toEqual([
		'workspace',
		'http',
		'https://example.test',
		'new-secret',
		'Example',
		'{"auth":"bearer"}',
		true,
	]);
});

test('a stale reconnect is rejected before changing secrets', async () => {
	const { db, query } = fake_db([{ rows: [] }]);
	await expect(
		update_connection(db, 'workspace', 'connection', 3, input),
	).rejects.toThrow('changed or was removed');
	expect(query).toHaveBeenCalledOnce();
	expect(query.mock.calls[0]![0]).toContain('FOR UPDATE');
	expect(query.mock.calls[0]![1]).toEqual(['connection', 3]);
});

test('replacement updates the connection before deleting the old unreferenced secret', async () => {
	const { db, query } = fake_db([
		{ rows: [{ secret_id: 'old-secret' }] },
	]);

	await update_connection(db, 'workspace', 'connection', 3, input);
	const statements = query.mock.calls.map(([sql]) => sql);
	expect(statements[1]).toContain('INSERT INTO secrets');
	expect(statements[2]).toContain('UPDATE connections');
	expect(statements[3]).toContain('DELETE FROM connection_models');
	expect(statements[4]).toContain('DELETE FROM secrets');
	expect(statements[4]).toContain('NOT EXISTS');
	expect(query.mock.calls[2]![1]?.at(-1)).toBe('new-secret');
	expect(query.mock.calls[4]![1]).toEqual(['old-secret']);
});

test('omitting a replacement preserves the original secret reference', async () => {
	const { db, query } = fake_db([
		{ rows: [{ secret_id: 'old-secret' }] },
	]);

	await update_connection(db, 'workspace', 'connection', 3, {
		...input,
		secret: undefined,
	});
	expect(query.mock.calls[1]![1]?.at(-1)).toBe('old-secret');
	expect(
		query.mock.calls.some(
			([sql]) =>
				sql.includes('DELETE FROM secrets') ||
				sql.includes('INSERT INTO secrets'),
		),
	).toBe(false);
});

test('auth none clears and cleans the stored secret', async () => {
	const { db, query } = fake_db([
		{ rows: [{ secret_id: 'old-secret' }] },
	]);

	await update_connection(db, 'workspace', 'connection', 3, {
		...input,
		config: { auth: 'none' },
		secret: null,
	});
	expect(query.mock.calls[1]![1]?.at(-1)).toBeNull();
	expect(query.mock.calls[3]![1]).toEqual(['old-secret']);
});

test('late check results cannot overwrite replacement status', async () => {
	const { db, query } = fake_db([{ rows: [], rowCount: 0 }]);
	await expect(
		save_connection_check(db, 'workspace', 'connection', 3, {
			ok: false,
			message: 'Authentication failed.',
		}),
	).rejects.toThrow('changed or was removed');
	expect(query.mock.calls[0]![1]).toEqual([
		'connection',
		3,
		'Authentication failed.',
	]);
});

test('active runs prevent any disconnect changes', async () => {
	const { db, query } = fake_db([
		{ rows: [] },
		{ rows: [{ secret_id: 'old-secret' }] },
		{ rows: [{ id: 'active-run' }] },
	]);

	await expect(
		remove_connection(db, 'workspace', 'connection'),
	).rejects.toThrow('Stop active runs');
	expect(query).toHaveBeenCalledTimes(3);
	expect(query.mock.calls[0]![0]).toContain('pg_advisory_xact_lock');
	expect(query.mock.calls[2]![0]).toContain(
		"'queued', 'running', 'needs_input'",
	);
});

test('disconnect clears bindings and secrets without deleting run history', async () => {
	const { db, query } = fake_db([
		{ rows: [] },
		{ rows: [{ secret_id: 'old-secret' }] },
		{ rows: [] },
	]);

	await remove_connection(db, 'workspace', 'connection');
	const statements = query.mock.calls.map(([sql]) => sql);
	expect(statements[3]).toContain('DELETE FROM capability_bindings');
	expect(statements[4]).toContain('DELETE FROM connection_models');
	expect(statements[5]).toContain(
		'deleted_at = now(), secret_id = NULL',
	);
	expect(statements[6]).toContain('DELETE FROM secrets');
	expect(
		statements.some((sql) =>
			/DELETE FROM (runs|connections)\b/.test(sql),
		),
	).toBe(false);
});

test('unknown or other-workspace connections cannot be disconnected', async () => {
	const { db, query } = fake_db([{ rows: [] }, { rows: [] }]);
	await expect(
		remove_connection(db, 'workspace', 'connection'),
	).rejects.toThrow('Unknown connection.');
	expect(query).toHaveBeenCalledTimes(2);
});

test('background model checks skip replaced or disconnected credentials', async () => {
	const { db, query } = fake_db([{ rows: [], rowCount: 0 }]);
	await save_connection_models(
		db,
		'workspace',
		'connection',
		{ model_ids: ['stale-model'] },
		3,
	);
	expect(query).toHaveBeenCalledOnce();
	expect(query.mock.calls[0]![0]).toContain('deleted_at IS NULL');
	expect(query.mock.calls[0]![0]).toContain('FOR UPDATE');
	expect(query.mock.calls[0]![1]).toEqual(['connection', 3]);
});

test('background model checks lock the checked revision before recording availability', async () => {
	const { db, query } = fake_db([
		{ rows: [{ id: 'connection' }], rowCount: 1 },
	]);

	await save_connection_models(
		db,
		'workspace',
		'connection',
		{ model_ids: ['new-model'] },
		4,
	);
	expect(query.mock.calls[1]![0]).toContain(
		'DELETE FROM connection_models',
	);
	expect(query.mock.calls[2]![1]).toEqual([
		'connection',
		'workspace',
		['new-model'],
	]);
	expect(query.mock.calls[3]![0]).toContain('UPDATE connections');
});

test('metadata listing excludes secrets and disconnected connections', async () => {
	const { db, query, with_workspace } = fake_db([{ rows: [] }]);
	await expect(
		list_connection_summaries(db, 'workspace'),
	).resolves.toEqual([]);
	const sql = query.mock.calls[0]![0];
	expect(sql).not.toMatch(/sealed|secret_id/);
	expect(sql).toContain('deleted_at IS NULL');
	expect(sql).toContain('coalesce(c.name, c.adapter)');
	expect(with_workspace.mock.calls[0]![0]).toBe('workspace');
});

test('runtime service listing is workspace-scoped, sealed and limited to service adapters', async () => {
	const { db, query, with_workspace } = fake_db([{ rows: [] }]);
	await expect(
		list_service_connections(db, 'workspace'),
	).resolves.toEqual([]);
	const sql = query.mock.calls[0]![0];
	expect(sql).toContain('c.adapter = ANY($1)');
	expect(query.mock.calls[0]![1]).toEqual([
		['github', 'http', 'mcp'],
	]);
	expect(sql).toContain('s.sealed');
	expect(sql).toContain('deleted_at IS NULL');
	expect(with_workspace.mock.calls[0]![0]).toBe('workspace');
});
