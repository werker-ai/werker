import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	permission: vi.fn(),
	admin: vi.fn(),
	event: { locals: {} },
}));

vi.mock('$app/server', () => ({
	getRequestEvent: () => mocks.event,
}));

vi.mock('#lib/server/auth/access.js', () => ({
	require_permission: mocks.permission,
	require_instance_admin: mocks.admin,
}));

import {
	checked,
	checked_form,
	found,
	instance_admin,
	membership_for,
} from './guards.js';

beforeEach(() => {
	vi.clearAllMocks();
});

describe('membership_for', () => {
	it('checks the permission on the current request, without a redirect', () => {
		const membership = { workspace_id: 'workspace-a' };
		mocks.permission.mockReturnValue(membership);

		expect(membership_for('view:run')).toBe(membership);
		expect(mocks.permission).toHaveBeenCalledWith(
			mocks.event,
			'view:run',
			{ redirect_to_sign_in: false },
		);
	});
});

describe('instance_admin', () => {
	it('checks the current request and gives its user', () => {
		const user = { id: 'user-id', instance_admin: true };
		mocks.admin.mockReturnValue(user);

		expect(instance_admin()).toBe(user);
		expect(mocks.admin).toHaveBeenCalledWith(mocks.event);
	});
});

describe('checked', () => {
	it('gives back what the work resolves to', async () => {
		await expect(
			checked(() => Promise.resolve('saved')),
		).resolves.toBe('saved');
	});

	it('turns a TypeError into a 400 with its message', async () => {
		await expect(
			checked(() =>
				Promise.reject(new TypeError('Name is required.')),
			),
		).rejects.toMatchObject({
			status: 400,
			body: { message: 'Name is required.' },
		});
	});

	it('catches a TypeError thrown before the work returns a promise', async () => {
		await expect(
			checked((): Promise<string> => {
				throw new TypeError('Not an ID.');
			}),
		).rejects.toMatchObject({ status: 400 });
	});

	it('passes any other failure on unchanged', async () => {
		const failure = new Error('connection lost');

		await expect(checked(() => Promise.reject(failure))).rejects.toBe(
			failure,
		);
	});
});

describe('checked_form', () => {
	it('gives back what the work resolves to', async () => {
		await expect(
			checked_form(() => Promise.resolve('run-id')),
		).resolves.toBe('run-id');
	});

	it('turns a TypeError into a validation issue with its message', async () => {
		await expect(
			checked_form(() =>
				Promise.reject(new TypeError('Choose a model.')),
			),
		).rejects.toMatchObject({
			issues: [{ message: 'Choose a model.' }],
		});
	});

	it('passes any other failure on unchanged', async () => {
		const failure = new Error('connection lost');

		await expect(
			checked_form(() => Promise.reject(failure)),
		).rejects.toBe(failure);
	});
});

describe('found', () => {
	it.each([{ id: 'run-id' }, 'thread-id', true])(
		'gives back %j',
		(value) => {
			expect(found(value)).toBe(value);
		},
	);

	it.each([null, undefined, false, ''])(
		'is a 404 for %j',
		(value) => {
			expect(() => found(value)).toThrow(
				expect.objectContaining({
					status: 404,
					body: expect.objectContaining({ message: 'Not found' }),
				}),
			);
		},
	);
});
