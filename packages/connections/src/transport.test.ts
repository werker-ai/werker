import type { JsonValue } from '@werkerai/domain';
import { afterEach, expect, test, vi } from 'vitest';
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

/** Stubs `fetch`; each call answers with a new `reply()`. */
function stub_fetch(
	reply: () => Response = () => json({ ok: true }),
) {
	const fetch_mock = vi.fn(async (_url: URL, _init: RequestInit) =>
		reply(),
	);

	vi.stubGlobal('fetch', fetch_mock);

	return fetch_mock;
}

const sent_headers = (init: RequestInit | undefined) =>
	Object.fromEntries(new Headers(init?.headers));

afterEach(() => vi.unstubAllGlobals());

test('only GitHub and HTTP connections take API requests', async () => {
	const fetch_mock = stub_fetch();

	await expect(
		service_request(
			{ ...http, adapter: 'mcp' },
			{ method: 'GET', path: '' },
		),
	).rejects.toThrow(
		new TypeError(
			'This connection does not support HTTP API requests.',
		),
	);
	expect(fetch_mock).not.toHaveBeenCalled();
});

test('an unsupported method is refused before anything is sent', async () => {
	const fetch_mock = stub_fetch();

	await expect(
		service_request(http, { method: 'TRACE', path: '/items' }),
	).rejects.toThrow(new TypeError('Unsupported HTTP method.'));
	// The path is checked first.
	await expect(
		service_request(http, { method: 'TRACE', path: '//elsewhere' }),
	).rejects.toThrow(
		'Use a path within the saved connection endpoint.',
	);
	// The endpoint is checked before the method.
	await expect(
		service_request(
			{ ...http, base_url: null },
			{ method: 'TRACE', path: '/items' },
		),
	).rejects.toThrow('A service URL is required.');
	expect(fetch_mock).not.toHaveBeenCalled();
});

test('the URL is the endpoint and the path joined by one slash, or the endpoint itself', async () => {
	const fetch_mock = stub_fetch();

	await service_request(http, { method: 'GET', path: '' });
	await service_request(http, { method: 'GET', path: 'items' });
	await service_request(
		{ ...http, base_url: 'https://service.example/api/' },
		{ method: 'GET', path: '/items?limit=2' },
	);

	expect(
		fetch_mock.mock.calls.map((call) => String(call[0])),
	).toEqual([
		'https://service.example/api',
		'https://service.example/api/items',
		'https://service.example/api/items?limit=2',
	]);
});

test('a request carries the credential, accept and user agent, and a JSON body only when it can', async () => {
	const fetch_mock = stub_fetch();

	await service_request(http, {
		method: 'patch',
		path: '/items/1',
		body: { name: 'item' },
	});
	await service_request(http, {
		method: 'get',
		path: '/items',
		body: { ignored: true },
	});
	await service_request(http, { method: 'HEAD', path: '', body: 1 });
	await service_request(http, { method: 'DELETE', path: '/items/1' });

	const [patch, get, head, del] = fetch_mock.mock.calls.map(
		(call) => call[1],
	);

	expect(patch).toMatchObject({
		method: 'PATCH',
		body: '{"name":"item"}',
		redirect: 'error',
	});
	expect(sent_headers(patch)).toEqual({
		accept: 'application/json',
		authorization: `Bearer ${key}`,
		'content-type': 'application/json',
		'user-agent': 'werker',
	});

	for (const [init, method] of [
		[get, 'GET'],
		[head, 'HEAD'],
		[del, 'DELETE'],
	] as const) {
		expect(init?.method).toBe(method);
		expect(init).not.toHaveProperty('body');
		expect(sent_headers(init)).toEqual({
			accept: 'application/json',
			authorization: `Bearer ${key}`,
			'user-agent': 'werker',
		});
	}
});

test('the caller’s signal reaches the request', async () => {
	const fetch_mock = stub_fetch();
	const stopped = new AbortController();

	stopped.abort();
	await service_request(http, { method: 'GET', path: '' });
	await service_request(
		http,
		{ method: 'GET', path: '' },
		stopped.signal,
	);

	expect(
		fetch_mock.mock.calls.map((call) => call[1].signal?.aborted),
	).toEqual([false, true]);
});

test('the reply is its status with a JSON body, text, or null, with the credential redacted', async () => {
	const replies = [
		json({ echoed: key }, 201),
		new Response(`plain ${key}`),
		new Response(null, { status: 204 }),
		new Response('{"not json'),
	];

	stub_fetch(() => replies.shift()!);

	const request = { method: 'GET', path: '' };

	expect(await service_request(http, request)).toEqual({
		status: 201,
		body: { echoed: '[redacted]' },
	});
	expect(await service_request(http, request)).toEqual({
		status: 200,
		body: 'plain [redacted]',
	});
	expect(await service_request(http, request)).toEqual({
		status: 204,
		body: null,
	});
	expect(await service_request(http, request)).toEqual({
		status: 200,
		body: '{"not json',
	});
});

test('a failure says only the status, that the reply was too large, or that the request failed', async () => {
	const megabyte = new Uint8Array(1024 * 1024);
	let sent = 0;

	const replies = [
		() => new Response(key, { status: 401 }),
		() =>
			new Response(
				new ReadableStream({
					pull(controller) {
						if (sent++ > 16) controller.close();
						else controller.enqueue(megabyte);
					},
				}),
			),
		() => {
			throw new Error(`network ${key}`);
		},
	];

	stub_fetch(() => replies.shift()!());

	const request = { method: 'GET', path: '' };

	await expect(service_request(http, request)).rejects.toThrow(
		/^Connection request failed \(HTTP 401\)\.$/,
	);
	await expect(service_request(http, request)).rejects.toThrow(
		/^Connection response is too large\.$/,
	);
	await expect(service_request(http, request)).rejects.toThrow(
		/^Connection request failed\.$/,
	);
});

test('a connection with no credential fails without sending', async () => {
	const fetch_mock = stub_fetch();
	const { key: _key, ...keyless } = http;

	await expect(
		service_request(keyless, { method: 'GET', path: '' }),
	).rejects.toThrow(/^Connection request failed\.$/);
	expect(fetch_mock).not.toHaveBeenCalled();

	await service_request(
		{ ...keyless, config: { auth: 'none' } },
		{ method: 'GET', path: '' },
	);
	expect(sent_headers(fetch_mock.mock.calls[0]?.[1])).toEqual({
		accept: 'application/json',
		'user-agent': 'werker',
	});
});

test('GitHub with selected repositories refuses other repositories and repository administration, each with its reason', async () => {
	const fetch_mock = stub_fetch();

	const outside =
		'This GitHub request is outside the selected repositories.';

	const administration =
		'Repository administration is unavailable with selected repositories.';

	for (const [method, path, message] of [
		['GET', '/user', outside],
		['GET', '', outside],
		['GET', '/repos/owner/other', outside],
		['GET', '/repos/owner/selected-too/issues', outside],
		['PATCH', '/repos/owner/selected', administration],
		['DELETE', '/repos/owner/selected/', administration],
		['POST', '/repos/owner/selected/transfer', administration],
		[
			'POST',
			'/repos/owner/selected/issues/1/transfer/',
			administration,
		],
	] as const) {
		await expect(
			service_request(github, { method, path }),
		).rejects.toThrow(new TypeError(message));
	}

	expect(fetch_mock).not.toHaveBeenCalled();

	for (const [method, path] of [
		['GET', '/repos/owner/selected'],
		['HEAD', '/repos/Owner/Selected/'],
		['GET', '/repos/owner/selected/transfer'],
		['POST', '/repos/owner/selected/issues'],
	] as const) {
		await expect(
			service_request(github, { method, path }),
		).resolves.toEqual({ status: 200, body: { ok: true } });
	}

	expect(fetch_mock).toHaveBeenCalledTimes(4);
});

test('GitHub without selected repositories reaches any path on api.github.com', async () => {
	const fetch_mock = stub_fetch();

	for (const config of [{}, { repositories: [] }]) {
		await service_request(
			{ ...github, config },
			{ method: 'PATCH', path: '/repos/owner/any', body: {} },
		);
	}

	await service_request(
		{ ...github, config: {} },
		{ method: 'GET', path: '' },
	);

	expect(
		fetch_mock.mock.calls.map((call) => String(call[0])),
	).toEqual([
		'https://api.github.com/repos/owner/any',
		'https://api.github.com/repos/owner/any',
		'https://api.github.com/',
	]);
});
