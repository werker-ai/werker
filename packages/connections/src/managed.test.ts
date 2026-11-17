import type { JsonValue } from '@werkerai/domain';
import { afterEach, expect, test, vi } from 'vitest';
import {
	check_connection,
	validate_connection_setup,
} from './managed.ts';
import {
	service_request,
	type ServiceTransport,
} from './transport.ts';

const key = 'synthetic-private-credential';

const http: ServiceTransport = {
	adapter: 'http',
	base_url: 'https://service.example/api',
	key,
	config: {},
};

const github: ServiceTransport = {
	adapter: 'github',
	key,
	config: { repositories: ['owner/selected'] },
};

const json = (body: JsonValue, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});

afterEach(() => vi.unstubAllGlobals());

test('validates adapter, URL, headers and selected repositories without echoing input', () => {
	for (const input of [
		{ adapter: 'unknown', name: 'test' },
		{
			adapter: 'http',
			name: 'test',
			base_url: `https://user:${key}@service.example`,
		},
		{ adapter: 'http', name: 'test', base_url: 'file:///tmp/test' },
		{
			adapter: 'http',
			name: 'test',
			base_url: 'https://service.example',
			config: { auth: 'header' as const, header_name: 'Host' },
		},
		{
			adapter: 'github',
			name: 'test',
			config: { repositories: ['owner/../else'] },
		},
		{
			adapter: 'github',
			name: 'test',
			base_url: 'https://other.example',
		},
	]) {
		expect(() => validate_connection_setup(input)).toThrow(TypeError);

		try {
			validate_connection_setup(input);
		} catch (error) {
			expect(String(error)).not.toContain(key);
		}
	}

	expect(() =>
		validate_connection_setup({
			adapter: 'http',
			name: 'Local',
			base_url: 'http://localhost:9000',
			config: { auth: 'none' },
		}),
	).not.toThrow();
});

test('HTTP uses its saved endpoint and header auth, redacting successful echoes', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValue(
			json({ echoed: key, nested: [`Bearer ${key}`] }),
		);

	vi.stubGlobal('fetch', fetch_mock);
	expect(
		await service_request(
			{
				...http,
				config: { auth: 'header', header_name: 'x-api-key' },
			},
			{
				method: 'POST',
				path: '/items?limit=2',
				body: { name: 'item' },
			},
		),
	).toEqual({
		status: 200,
		body: { echoed: '[redacted]', nested: ['Bearer [redacted]'] },
	});
	expect(String(fetch_mock.mock.calls[0]?.[0])).toBe(
		'https://service.example/api/items?limit=2',
	);
	expect(fetch_mock.mock.calls[0]?.[1]).toMatchObject({
		method: 'POST',
		redirect: 'error',
		body: '{"name":"item"}',
	});
	expect(
		new Headers(fetch_mock.mock.calls[0]?.[1]?.headers).get(
			'x-api-key',
		),
	).toBe(key);
});

test('HTTP rejects absolute and ambiguous paths before sending credentials', async () => {
	const fetch_mock = vi.fn();
	vi.stubGlobal('fetch', fetch_mock);

	for (const path of [
		'https://elsewhere.example/',
		'//elsewhere.example/',
		'/\\elsewhere.example/',
		'/../other',
		'/%2e%2e/other',
		'/%2Felsewhere',
		'/%252e%252e/other',
	]) {
		await expect(
			service_request(http, { method: 'GET', path }),
		).rejects.toThrow();
	}

	expect(fetch_mock).not.toHaveBeenCalled();
});

test('safe errors do not include upstream bodies, thrown errors or credentials', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValueOnce(new Response(key, { status: 401 }))
		.mockRejectedValueOnce(new Error(`network ${key}`))
		.mockResolvedValueOnce(
			new Response(null, {
				status: 302,
				headers: { location: `https://elsewhere.example/${key}` },
			}),
		);

	vi.stubGlobal('fetch', fetch_mock);

	for (let i = 0; i < 3; i++) {
		await expect(
			service_request(http, { method: 'GET', path: '' }),
		).rejects.not.toThrow(key);
	}

	expect(fetch_mock).toHaveBeenCalledTimes(3);
	expect(
		fetch_mock.mock.calls.every(
			(call) => call[1].redirect === 'error',
		),
	).toBe(true);
});

test('GitHub selected repositories constrain API requests, not only discovery', async () => {
	const fetch_mock = vi.fn().mockResolvedValue(json({ ok: true }));
	vi.stubGlobal('fetch', fetch_mock);
	await service_request(github, {
		method: 'POST',
		path: '/repos/OWNER/SELECTED/issues',
		body: { title: 'hello' },
	});
	expect(String(fetch_mock.mock.calls[0]?.[0])).toBe(
		'https://api.github.com/repos/OWNER/SELECTED/issues',
	);

	for (const path of [
		'/user/repos',
		'/repos/owner/other/issues',
		'/repos/owner/selected/../other/issues',
		'/graphql',
		'/repos/owner/selected/transfer',
		'/repos/owner/selected',
	]) {
		await expect(
			service_request(github, { method: 'POST', path }),
		).rejects.toThrow();
	}

	expect(fetch_mock).toHaveBeenCalledTimes(1);
});

test('GitHub connection check tests the user and every selected repository', async () => {
	const fetch_mock = vi
		.fn()
		.mockImplementation(async () => json({ ok: true }));

	vi.stubGlobal('fetch', fetch_mock);
	expect((await check_connection(github)).ok).toBe(true);
	expect(
		fetch_mock.mock.calls.map((call) => String(call[0])),
	).toEqual([
		'https://api.github.com/user',
		'https://api.github.com/repos/owner/selected',
	]);
	fetch_mock.mockResolvedValueOnce(
		new Response(key, { status: 403 }),
	);
	expect(await check_connection(github)).toMatchObject({ ok: false });
	expect(
		JSON.stringify(await check_connection(github)),
	).not.toContain(key);
});

test('HTTP no-auth checks GET the exact configured endpoint without credentials', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValue(new Response(null, { status: 204 }));

	vi.stubGlobal('fetch', fetch_mock);
	expect(
		(await check_connection({ ...http, config: { auth: 'none' } }))
			.ok,
	).toBe(true);
	expect(
		new Headers(fetch_mock.mock.calls[0]?.[1]?.headers).get(
			'authorization',
		),
	).toBeNull();
	expect(fetch_mock.mock.calls[0]?.[1]?.method).toBe('GET');
});

test('HTTP checks use the configured relative check path without claiming semantic authentication', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValue(json({ permitted: false }));

	vi.stubGlobal('fetch', fetch_mock);

	const checked = await check_connection({
		...http,
		config: { check_path: '/auth.test' },
	});

	expect(String(fetch_mock.mock.calls[0]?.[0])).toBe(
		'https://service.example/api/auth.test',
	);
	expect(checked).toEqual({
		ok: true,
		message:
			'HTTP endpoint responded successfully. Application-specific permissions are not verified.',
	});
	expect(() =>
		validate_connection_setup({
			adapter: 'http',
			name: 'API',
			base_url: http.base_url!,
			config: { check_path: '//elsewhere.example' },
		}),
	).toThrow();
});

test('HTTP checks fail when a successful response body says ok is false', async () => {
	vi.stubGlobal(
		'fetch',
		vi
			.fn()
			.mockResolvedValue(json({ ok: false, error: 'invalid_auth' })),
	);

	const refused = await check_connection({
		...http,
		config: { check_path: '/auth.test' },
	});

	expect(refused.ok).toBe(false);
	expect(JSON.stringify(refused)).not.toContain('invalid_auth');
	vi.stubGlobal(
		'fetch',
		vi.fn().mockResolvedValue(json({ ok: true, team: 'Example' })),
	);
	expect((await check_connection(http)).ok).toBe(true);
});

test('model checks use listing or a small classifier request and mask failures', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValueOnce(json({ data: [{ id: 'one' }] }))
		.mockResolvedValueOnce(
			json({ answers: { check: { type: 'noul', noul: 1 } } }),
		)
		.mockResolvedValueOnce(new Response(key, { status: 401 }));

	vi.stubGlobal('fetch', fetch_mock);
	expect(
		await check_connection({ adapter: 'openai', key, config: {} }),
	).toEqual({ ok: true, message: 'Connected. 1 models available.' });
	expect(
		(await check_connection({ adapter: 'typesafe', key, config: {} }))
			.ok,
	).toBe(true);
	expect(fetch_mock.mock.calls[1]?.[1]?.redirect).toBe('error');

	const failure = await check_connection({
		adapter: 'fireworks',
		key,
		config: {},
	});

	expect(failure.ok).toBe(false);
	expect(JSON.stringify(failure)).not.toContain(key);
});
