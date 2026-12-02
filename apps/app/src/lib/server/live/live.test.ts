import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	permission: vi.fn(),
	event: { request: new Request('http://werker.test/') },
}));

vi.mock('$app/env', () => ({ dev: false }));

vi.mock('$app/server', () => ({
	getRequestEvent: () => mocks.event,
}));

vi.mock('#lib/server/auth/access.js', () => ({
	require_permission: mocks.permission,
}));

vi.mock('#lib/server/db.js', () => ({ db: {}, auth: () => ({}) }));

vi.mock('@werkerai/core', () => ({
	current_user: vi.fn(),
	has_permission: vi.fn(),
}));

import { current_user } from '@werkerai/core';
import { permitted_chunks, permitted_feed } from './live.js';

const membership = {
	workspace_id: 'workspace-a',
	workspace_name: 'Workspace A',
};

beforeEach(() => {
	vi.clearAllMocks();
	mocks.permission.mockReturnValue(membership);
});

test('a permitted feed follows the workspace with the request signal and sends its values', async () => {
	const follow = vi.fn(async function* (
		_workspace_id: string,
		_options: { signal: AbortSignal },
	) {
		yield 'first';
		yield 'second';
	});

	const feed = permitted_feed('view:run', follow);
	const sent: string[] = [];

	for await (const value of feed.values) sent.push(value);

	expect(mocks.permission).toHaveBeenCalledWith(
		mocks.event,
		'view:run',
		{ redirect_to_sign_in: false },
	);
	expect(follow).toHaveBeenCalledWith('workspace-a', {
		signal: mocks.event.request.signal,
	});
	expect(feed.membership).toBe(membership);
	expect(sent).toEqual(['first', 'second']);
});

test('run stream drops the first chunk after session expiry and cancels its source', async () => {
	const clock = vi.spyOn(Date, 'now').mockReturnValue(0);

	try {
		const stop = Promise.withResolvers<void>();

		const source = new ReadableStream<Uint8Array>({
			pull(controller) {
				controller.enqueue(new Uint8Array([1]));
			},
			cancel() {
				stop.resolve();
			},
		});

		const reader = source
			.pipeThrough(
				permitted_chunks(
					mocks.event,
					{ ...membership, role: 'member' },
					'view:run',
				),
			)
			.getReader();

		expect((await reader.read()).value).toEqual(new Uint8Array([1]));
		expect(current_user).not.toHaveBeenCalled();
		clock.mockReturnValue(60_000);
		vi.mocked(current_user).mockResolvedValueOnce(null);
		expect((await reader.read()).done).toBe(true);
		expect(current_user).toHaveBeenCalledOnce();
		await stop.promise;
	} finally {
		clock.mockRestore();
	}
});

test('a refused permission opens no feed', () => {
	const refusal = new Error('refused');
	const follow = vi.fn();

	mocks.permission.mockImplementation(() => {
		throw refusal;
	});

	expect(() => permitted_feed('view:run', follow)).toThrow(refusal);
	expect(follow).not.toHaveBeenCalled();
});
