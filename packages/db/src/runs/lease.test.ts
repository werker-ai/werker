import { expect, test, vi } from 'vitest';
import type { Db, Queryable } from '../client/client.ts';
import {
	answer_run,
	cancel_run,
	finish_run,
	pause_run,
	renew_run_lease,
} from './runs.ts';

test('answer is accepted only once', async () => {
	const query = vi.fn(async (_sql: string, _values?: unknown[]) => ({
		rowCount: 1,
		rows: [{ attempts: 3 }],
	}));

	// @ts-expect-error The pg stream and callback overloads are not used.
	const client_query: Queryable['query'] = query;

	const unused = (): never => {
		throw new Error('Unexpected call');
	};

	const db: Db = {
		query: unused,
		with_workspace: async (_workspace, fn) =>
			fn({ query: client_query }),
		with_user: unused,
		listen: unused,
		close: unused,
	};

	expect(await answer_run(db, 'workspace', 'run', 'answer', 2)).toBe(
		true,
	);
	expect(query.mock.calls[0]?.[0]).toContain(
		"status = 'needs_input' AND resumes = $3",
	);
	// An accepted answer also wakes the room the turn is in.
	expect(query).toHaveBeenCalledTimes(2);
	expect(query.mock.calls[1]?.[0]).toContain(
		'factory_messages_changed',
	);
	query.mockClear();
	query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
	expect(await answer_run(db, 'workspace', 'run', 'stale', 2)).toBe(
		false,
	);
	expect(query).toHaveBeenCalledTimes(1);
});

test('only a successful pause commits what the current attempt asked', async () => {
	const query = vi.fn(async (_sql: string, _values?: unknown[]) => ({
		rowCount: 1,
	}));

	// @ts-expect-error The pg stream and callback overloads are not used.
	const client_query: Queryable['query'] = query;

	const unused = (): never => {
		throw new Error('Unexpected call');
	};

	const db: Db = {
		query: unused,
		with_workspace: async (_workspace, fn) =>
			fn({ query: client_query }),
		with_user: unused,
		listen: unused,
		close: unused,
	};

	await pause_run(
		db,
		'workspace',
		'run',
		{ index: 0, needs: 'Question?', outputs: [] },
		3,
	);
	expect(query.mock.calls[2]?.[0]).toContain(
		'SET pause_committed = true',
	);
	expect(query.mock.calls[2]?.[1]).toEqual(['run', 3]);
	query.mockClear();
	query
		.mockResolvedValueOnce({ rowCount: 1 })
		.mockResolvedValueOnce({ rowCount: 0 });
	await pause_run(
		db,
		'workspace',
		'run',
		{ index: 0, needs: 'Question?', outputs: [] },
		3,
	);
	expect(query).toHaveBeenCalledTimes(2);
});

test('worker mutations require a live lease but cancellation does not', async () => {
	const query = vi.fn(async (_sql: string, _values?: unknown[]) => ({
		rowCount: 0,
	}));

	// @ts-expect-error The pg stream and callback overloads are not used.
	const client_query: Queryable['query'] = query;

	const unused = (): never => {
		throw new Error('Unexpected call');
	};

	const db: Db = {
		query: unused,
		with_workspace: async (_workspace, fn) =>
			fn({ query: client_query }),
		with_user: unused,
		listen: unused,
		close: unused,
	};

	await expect(
		renew_run_lease(db, 'workspace', 'run', '1 minute', 1),
	).resolves.toBe(false);
	await finish_run(
		db,
		'workspace',
		'run',
		{ status: 'done', result: 'stale', error: null },
		1,
	);
	await pause_run(
		db,
		'workspace',
		'run',
		{ index: 0, needs: 'Question?', outputs: [] },
		1,
	);
	await cancel_run(db, 'workspace', 'run');

	for (const call of [
		query.mock.calls[1]!,
		query.mock.calls[3]!,
		query.mock.calls[5]!,
	])
		expect(call[0]).toContain('lease_until > clock_timestamp()');
	expect(query.mock.calls[6]?.[0]).not.toContain('lease_until >');
	expect(query).toHaveBeenCalledTimes(7);
});
