import { renew_run_lease, run_is_live, type Db } from '@werkerai/db';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { run_claim } from './claim.ts';

vi.mock('@werkerai/db', () => ({
	renew_run_lease: vi.fn(),
	run_is_live: vi.fn(),
}));

// SAFETY: the claim only hands the database on to the two functions
// faked above.
const db = {} as Db;

const claimed = {
	run_id: '00000000-0000-4000-8000-000000000001',
	run_workspace_id: 'workspace',
	run_attempts: 2,
};

const abort = vi.fn(async () => {});

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.mocked(renew_run_lease).mockResolvedValue(true);
	vi.mocked(run_is_live).mockResolvedValue(true);
});

afterEach(() => {
	vi.restoreAllMocks();
});

test('a renewed lease keeps the run going and refreshes the Git grants', async () => {
	const claim = run_claim(db, claimed);
	const refresh = vi.fn(async () => {});

	claim.aborts_with(abort);
	claim.renews_with(refresh);
	await claim.keep();
	expect(renew_run_lease).toHaveBeenCalledWith(
		db,
		'workspace',
		claimed.run_id,
		'30 seconds',
		2,
	);
	expect(refresh).toHaveBeenCalledOnce();
	expect(claim.context.abortSignal?.aborted).toBe(false);
	expect(claim.stopping()).toBeUndefined();
});

test('a failed Git grant refresh does not stop the run', async () => {
	const claim = run_claim(db, claimed);

	claim.renews_with(async () => {
		throw new Error('Gateway unavailable');
	});
	await claim.keep();
	expect(claim.context.abortSignal?.aborted).toBe(false);
});

test('a stopped run is cancelled and its durable tasks aborted, once', async () => {
	vi.mocked(renew_run_lease).mockResolvedValue(false);
	vi.mocked(run_is_live).mockResolvedValue(false);

	const claim = run_claim(db, claimed);
	const refresh = vi.fn(async () => {});

	claim.aborts_with(abort);
	claim.renews_with(refresh);
	await claim.keep();
	await claim.keep();
	await claim.stopping();
	expect(claim.context.abortSignal?.aborted).toBe(true);
	expect(abort).toHaveBeenCalledOnce();
	expect(refresh).not.toHaveBeenCalled();
});

test('a run claimed by another worker is cancelled here, and its durable tasks are left alone', async () => {
	vi.mocked(renew_run_lease).mockResolvedValue(false);

	const claim = run_claim(db, claimed);

	claim.aborts_with(abort);
	await claim.keep();
	claim.abort_if_stopped();
	expect(claim.context.abortSignal?.aborted).toBe(true);
	expect(abort).not.toHaveBeenCalled();
	expect(claim.stopping()).toBeUndefined();
});

test('a renewal that fails is cancelled here, and its durable tasks are left for recovery', async () => {
	vi.mocked(renew_run_lease).mockRejectedValue(
		new Error('Database unavailable'),
	);

	const claim = run_claim(db, claimed);

	claim.aborts_with(abort);
	await claim.keep();
	expect(claim.context.abortSignal?.aborted).toBe(true);
	expect(abort).not.toHaveBeenCalled();
	expect(run_is_live).not.toHaveBeenCalled();
});

test('a run stopped before its tasks could be aborted is aborted once they can be', async () => {
	vi.mocked(renew_run_lease).mockResolvedValue(false);
	vi.mocked(run_is_live).mockResolvedValue(false);

	const claim = run_claim(db, claimed);

	await claim.keep();
	expect(claim.stopping()).toBeUndefined();
	claim.aborts_with(abort);
	claim.abort_if_stopped();
	await claim.stopping();
	expect(abort).toHaveBeenCalledOnce();
});

test('a failed abort is logged, not thrown', async () => {
	vi.mocked(renew_run_lease).mockResolvedValue(false);
	vi.mocked(run_is_live).mockResolvedValue(false);

	const claim = run_claim(db, claimed);

	claim.aborts_with(async () => {
		throw new Error('Storage closed');
	});
	await claim.keep();
	await expect(claim.stopping()).resolves.toBeUndefined();
	expect(console.log).toHaveBeenCalledWith(
		expect.stringContaining('abort failed: Error: Storage closed'),
	);
});
