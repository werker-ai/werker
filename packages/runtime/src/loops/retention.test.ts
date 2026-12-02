import type { Db } from '@werkerai/db';
import { afterEach, expect, test, vi } from 'vitest';
import { delete_expired, start_retention } from './retention.ts';

// SAFETY: the delete is a fake, so db is only handed on, never used.
const db = {} as Db;

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

test('it logs how many rows went from each table', async () => {
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});

	const done = await delete_expired(db, async () => [
		{ table_name: 'run_events', deleted: 3 },
		{ table_name: 'audit_events', deleted: 0 },
	]);

	expect(done).toBe(true);
	expect(log).toHaveBeenCalledWith(
		'expired records deleted: run_events 3, audit_events 0',
	);
});

test('a failure is logged, not thrown', async () => {
	const error = vi
		.spyOn(console, 'error')
		.mockImplementation(() => {});

	const done = await delete_expired(db, async () => {
		throw new Error('down');
	});

	expect(done).toBe(false);
	expect(error).toHaveBeenCalledWith(
		'deleting expired records failed: down',
	);
});

test('it deletes at start, then every day until stopped', async () => {
	vi.useFakeTimers();
	vi.spyOn(console, 'log').mockImplementation(() => {});
	const remove = vi.fn(async () => []);

	const stop = start_retention(db, remove);

	expect(remove).toHaveBeenCalledTimes(1);

	await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
	expect(remove).toHaveBeenCalledTimes(2);

	stop();
	await vi.advanceTimersByTimeAsync(48 * 60 * 60_000);
	expect(remove).toHaveBeenCalledTimes(2);
});
