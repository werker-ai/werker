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

const failed_check = {
	ok: false,
	message:
		'Connection check failed. Check the endpoint, credentials and access permissions.',
};

test('a model connection with no credential is refused without a request', async () => {
	const fetch_mock = vi.fn();

	vi.stubGlobal('fetch', fetch_mock);

	for (const adapter of ['openai', 'anthropic', 'typesafe']) {
		expect(await check_connection({ adapter, config: {} })).toEqual({
			ok: false,
			message: 'A credential is required.',
		});
	}

	expect(fetch_mock).not.toHaveBeenCalled();
});

test('a connection whose settings are invalid fails the check without a request', async () => {
	const fetch_mock = vi.fn();

	vi.stubGlobal('fetch', fetch_mock);

	expect(
		await check_connection({ adapter: 'unknown', key, config: {} }),
	).toEqual(failed_check);
	expect(
		await check_connection({ ...http, base_url: 'file:///tmp' }),
	).toEqual(failed_check);
	// An HTTP connection needs its credential unless it says it has none.
	expect(
		await check_connection({
			adapter: 'http',
			base_url: http.base_url,
			config: {},
		}),
	).toEqual(failed_check);
	expect(fetch_mock).not.toHaveBeenCalled();
});

test('a model adapter with a key check asks the provider once whether it takes the key', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValueOnce(json({ data: [] }))
		.mockResolvedValueOnce(new Response(key, { status: 401 }));

	vi.stubGlobal('fetch', fetch_mock);

	const anthropic = { adapter: 'anthropic', key, config: {} };

	expect(await check_connection(anthropic)).toEqual({
		ok: true,
		message: 'Connection check succeeded.',
	});
	expect(String(fetch_mock.mock.calls[0]?.[0])).toBe(
		'https://api.anthropic.com/v1/models?limit=1',
	);
	expect(await check_connection(anthropic)).toEqual(failed_check);
	expect(fetch_mock).toHaveBeenCalledTimes(2);
});

test('a model listing that fails, fails the check', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn().mockResolvedValue(new Response(key, { status: 401 })),
	);

	expect(
		await check_connection({ adapter: 'openai', key, config: {} }),
	).toEqual(failed_check);
});

test('a classifier check that does not finish reports the model check failed', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValue(new Response(key, { status: 401 }));

	vi.stubGlobal('fetch', fetch_mock);

	const checked = await check_connection({
		adapter: 'typesafe',
		key,
		config: {},
	});

	expect(checked).toEqual({
		ok: false,
		message:
			'The model connection check failed. Check the endpoint and credentials.',
	});
	expect(fetch_mock).toHaveBeenCalledOnce();
});

test('the caller’s signal reaches model, GitHub and HTTP check requests', async () => {
	const fetch_mock = vi
		.fn()
		.mockImplementation(async () => json({ data: [] }));

	vi.stubGlobal('fetch', fetch_mock);

	const stopped = new AbortController();

	stopped.abort();

	for (const connection of [
		{ adapter: 'openai', key, config: {} },
		{ adapter: 'anthropic', key, config: {} },
		github,
		http,
	]) {
		await check_connection(connection, stopped.signal);
		await check_connection(connection);
	}

	expect(
		fetch_mock.mock.calls.map((call) => call[1].signal.aborted),
	).toEqual([
		true,
		false,
		true,
		false,
		// GitHub: the user, then the selected repository.
		true,
		true,
		false,
		false,
		true,
		false,
	]);
});

test('a GitHub check stops at the first request that fails', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValue(new Response(null, { status: 404 }));

	vi.stubGlobal('fetch', fetch_mock);

	expect(await check_connection(github)).toEqual(failed_check);
	expect(fetch_mock).toHaveBeenCalledOnce();

	fetch_mock
		.mockReset()
		.mockImplementation(async () => json({ login: 'someone' }));

	expect(
		await check_connection({
			...github,
			config: { repositories: ['owner/one', 'owner/two'] },
		}),
	).toEqual({ ok: true, message: 'Connection check succeeded.' });
	expect(
		fetch_mock.mock.calls.map((call) => [
			call[1].method,
			String(call[0]),
		]),
	).toEqual([
		['GET', 'https://api.github.com/user'],
		['GET', 'https://api.github.com/repos/owner/one'],
		['GET', 'https://api.github.com/repos/owner/two'],
	]);

	fetch_mock.mockClear();
	await check_connection({ ...github, config: {} });
	expect(fetch_mock).toHaveBeenCalledOnce();
});

test('a registry service with no GET check is checked with the request it names', async () => {
	const fetch_mock = vi.fn().mockResolvedValue(json({ data: [] }));

	vi.stubGlobal('fetch', fetch_mock);

	expect(
		await check_connection({
			adapter: 'http',
			base_url: 'https://kagi.com/api/v1',
			key,
			// The service's request wins over a check path.
			config: { service: 'kagi', check_path: '/ignored' },
		}),
	).toEqual({
		ok: true,
		message:
			'HTTP endpoint responded successfully. Application-specific permissions are not verified.',
	});
	expect(String(fetch_mock.mock.calls[0]?.[0])).toBe(
		'https://kagi.com/api/v1/search',
	);
	expect(fetch_mock.mock.calls[0]?.[1]).toMatchObject({
		method: 'POST',
		body: '{"query":"werker","limit":1}',
	});
});

test('an HTTP check that fails or is refused says so without upstream text', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValueOnce(new Response(key, { status: 500 }))
		.mockResolvedValueOnce(json({ ok: false, error: key }));

	vi.stubGlobal('fetch', fetch_mock);

	expect(await check_connection(http)).toEqual(failed_check);
	expect(await check_connection(http)).toEqual({
		ok: false,
		message:
			'The service rejected this request. Check the credential and its permissions.',
	});
});

test('an MCP check lists the server’s tools', async () => {
	const rpc = (id: number, result: JsonValue, session?: string) => {
		const headers = new Headers({
			'content-type': 'application/json',
		});

		if (session) headers.set('mcp-session-id', session);

		return new Response(
			JSON.stringify({ jsonrpc: '2.0', id, result }),
			{ headers },
		);
	};

	const fetch_mock = vi
		.fn()
		.mockResolvedValueOnce(
			rpc(
				1,
				{
					protocolVersion: '2025-06-18',
					capabilities: { tools: {} },
					serverInfo: { name: 'fixture', version: '1' },
				},
				'session-fixture',
			),
		)
		.mockResolvedValueOnce(new Response(null, { status: 202 }))
		.mockResolvedValueOnce(rpc(3, { tools: [{ name: 'first' }] }))
		.mockResolvedValueOnce(new Response(null, { status: 204 }));

	vi.stubGlobal('fetch', fetch_mock);

	expect(
		await check_connection({
			adapter: 'mcp',
			base_url: 'https://mcp.example/tools',
			key,
			config: {},
		}),
	).toEqual({ ok: true, message: 'Connection check succeeded.' });
	expect(fetch_mock).toHaveBeenCalledTimes(4);
});
