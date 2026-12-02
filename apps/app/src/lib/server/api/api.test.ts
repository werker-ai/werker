import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ check: vi.fn() }));

vi.mock('#lib/server/db.js', () => ({ db: {}, auth: () => ({}) }));

vi.mock('#lib/server/projects.js', () => ({ projects_dir: '/p' }));

vi.mock('#lib/server/api/operations.js', () => ({
	failure_status: {
		not_found: 404,
		refused: 403,
		conflict: 409,
		invalid: 400,
	},
}));

vi.mock('@werkerai/core', async (original) => ({
	...(await original<typeof import('@werkerai/core')>()),
	check_api_key: mocks.check,
}));

import { OperationError } from '@werkerai/core';
import { api_json, with_api_key } from './api.js';
import { download } from './download.js';

const holder = {
	user_id: 'user-id',
	email: 'ada@example.test',
	membership: { workspace_id: 'workspace-a' },
	key: { id: 'key-id', start: 'wk_abc', can_write: true },
};

const request = (headers: Record<string, string> = {}) =>
	new Request('http://localhost/api/v1', { headers });

beforeEach(() => {
	vi.resetAllMocks();
	mocks.check.mockResolvedValue(holder);
});

test('without a usable key nothing is run, and a session is no key', async () => {
	const answer = vi.fn();

	mocks.check.mockResolvedValue(null);

	const response = await with_api_key(
		request({ cookie: 'better-auth.session_token=x' }),
		answer,
	);

	expect(response.status).toBe(401);
	expect(response.headers.get('www-authenticate')).toBe('Bearer');
	expect(response.headers.get('werker-api-version')).toBe('1');
	expect(mocks.check.mock.calls[0]?.[2]).toBeUndefined();
	expect(answer).not.toHaveBeenCalled();
});

test.each([
	['cli', 'cli'],
	['mcp', 'mcp'],
	['app', 'api'],
	['made-up', 'api'],
])(
	'a client calling itself %s is recorded as %s',
	async (named, as) => {
		await with_api_key(
			request({ 'werker-client': named }),
			async ({ caller }) => {
				expect(caller).toMatchObject({
					client: as,
					user_id: 'user-id',
				});

				return api_json(null);
			},
		);
	},
);

test.each([
	['not_found', 404],
	['refused', 403],
	['conflict', 409],
	['invalid', 400],
] as const)(
	'%s answers %s in its own words',
	async (reason, status) => {
		const response = await with_api_key(request(), async () => {
			throw new OperationError(reason, 'In words.');
		});

		expect(response.status).toBe(status);
		expect(await response.json()).toEqual({
			error: { reason, message: 'In words.' },
		});
	},
);

test('a use case’s refusal is the caller’s mistake', async () => {
	const response = await with_api_key(request(), async () => {
		throw new TypeError('A model is required.');
	});

	expect(response.status).toBe(400);
});

test('a failure of Werker’s own is not told to the caller', async () => {
	await expect(
		with_api_key(request(), async () => {
			throw new Error('connection string');
		}),
	).rejects.toThrow('connection string');
});

test('a download names the API’s version too, or the CLI refuses it', async () => {
	const response = await with_api_key(request(), async () =>
		download('when.txt', new Uint8Array([1])),
	);

	expect(response.headers.get('werker-api-version')).toBe('1');
	expect(response.headers.get('content-disposition')).toContain(
		'attachment',
	);
});
