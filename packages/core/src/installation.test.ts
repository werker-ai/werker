import type { Auth } from '@werkerai/auth';
import type { AuthPool } from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import { installation_setup } from './installation.ts';

const state = vi.hoisted(() => ({
	present: false,
	created: 0,
	tail: Promise.resolve(),
}));

vi.mock('@werkerai/auth', () => ({
	add_user_to_workspace: vi.fn(async () => {
		state.created += 1;
		state.present = true;

		return { instance_admin: true };
	}),
}));

vi.mock('@werkerai/db', () => ({
	installation_has_users: vi.fn(async () => state.present),
	with_installation_lock: async <T>(
		_pool: AuthPool,
		work: () => Promise<T>,
	) => {
		const previous = state.tail;
		let release = () => {};

		state.tail = new Promise<void>((resolve) => {
			release = resolve;
		});
		await previous;

		try {
			return await work();
		} finally {
			release();
		}
	},
}));

// SAFETY: mocked auth functions never access the placeholder.
const auth = {} as Auth;

// SAFETY: mocked database functions never access the placeholder.
const pool = {} as AuthPool;

const input = {
	code: 'test-install-code',
	email: 'owner@example.com',
	password: 'test-password',
};

beforeEach(() => {
	state.present = false;
	state.created = 0;
	state.tail = Promise.resolve();
});

test('setup stays disabled without an install code', async () => {
	const setup = installation_setup(auth, pool, undefined);
	expect(await setup.pending()).toBe(false);
	await expect(setup.complete(input)).rejects.toThrow('not valid');
	expect(state.created).toBe(0);
});

test('an incorrect code cannot create an administrator', async () => {
	const setup = installation_setup(auth, pool, input.code);
	await expect(
		setup.complete({ ...input, code: 'wrong' }),
	).rejects.toThrow('not valid');
	await expect(
		setup.complete({ ...input, code: 'x'.repeat(input.code.length) }),
	).rejects.toThrow('not valid');
	expect(state.created).toBe(0);
});

test('setup creates one administrator and then closes', async () => {
	const setup = installation_setup(auth, pool, input.code);
	expect(await setup.pending()).toBe(true);

	const results = await Promise.allSettled([
		setup.complete(input),
		setup.complete(input),
	]);

	expect(results.map((result) => result.status)).toEqual([
		'fulfilled',
		'rejected',
	]);
	expect(state.created).toBe(1);
	expect(await setup.pending()).toBe(false);
	await expect(setup.complete(input)).rejects.toThrow(
		'already complete',
	);
});

test('existing CLI or development users close setup too', async () => {
	state.present = true;
	const setup = installation_setup(auth, pool, input.code);
	expect(await setup.pending()).toBe(false);
	await expect(setup.complete(input)).rejects.toThrow(
		'already complete',
	);
	expect(state.created).toBe(0);
});
