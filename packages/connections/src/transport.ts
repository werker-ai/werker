import type { ConnectionConfig, JsonValue } from '@werkerai/domain';
import * as v from 'valibot';

/** Remote API values cross this JSON boundary before entering durable tool results. */
export const json_value: v.GenericSchema<JsonValue> = v.lazy(() =>
	v.union([
		v.null(),
		v.boolean(),
		v.number(),
		v.string(),
		v.array(json_value),
		v.record(v.string(), json_value),
	]),
);

/** Decrypted only inside the worker/server. Never return this object to callers. */
export type ServiceTransport = {
	adapter: string;
	base_url?: string | null;
	key?: string;
	config: ConnectionConfig;
};

export function endpoint(value: string): URL {
	let url: URL;

	try {
		url = new URL(value);
	} catch {
		throw new TypeError('Enter a valid HTTP or HTTPS service URL.');
	}

	if (
		!['http:', 'https:'].includes(url.protocol) ||
		url.username ||
		url.password ||
		url.hash ||
		url.search
	) {
		throw new TypeError(
			'Use an HTTP or HTTPS service URL without credentials, query or fragment.',
		);
	}

	return url;
}

/** Reject ambiguous paths before URL normalization can hide a traversal. */
export function relative_path(path: string): void {
	if (
		/^[a-z][a-z\d+.-]*:/i.test(path) ||
		path.startsWith('//') ||
		/[\\#\s]/.test(path) ||
		path.split('').some((character) => character.charCodeAt(0) < 32)
	) {
		throw new TypeError(
			'Use a path within the saved connection endpoint.',
		);
	}

	for (const part of path.split('?')[0]!.split('/')) {
		let decoded: string;

		try {
			decoded = decodeURIComponent(part);
		} catch {
			throw new TypeError('Invalid request path.');
		}

		if (
			decoded === '.' ||
			decoded === '..' ||
			/[/\\%]/.test(decoded) ||
			decoded
				.split('')
				.some((character) => character.charCodeAt(0) < 32)
		) {
			throw new TypeError(
				'Use a path within the saved connection endpoint.',
			);
		}
	}
}

export function connection_endpoint(
	connection: ServiceTransport,
): URL {
	if (connection.adapter === 'github') {
		if (
			connection.base_url &&
			endpoint(connection.base_url).href !== 'https://api.github.com/'
		) {
			throw new TypeError(
				'GitHub connections use https://api.github.com.',
			);
		}

		return new URL('https://api.github.com');
	}

	if (!connection.base_url)
		throw new TypeError('A service URL is required.');

	return endpoint(connection.base_url);
}

export function auth_headers(connection: ServiceTransport) {
	const auth =
		connection.adapter === 'github'
			? 'bearer'
			: (connection.config.auth ?? 'bearer');

	if (auth === 'none') return new Headers();

	if (!connection.key)
		throw new TypeError('A credential is required.');

	if (auth === 'header') {
		const name = connection.config.header_name;

		if (
			!name ||
			!/^[!#$%&'*+.^_`|~\w-]+$/.test(name) ||
			/^(host|connection|content-length|transfer-encoding|cookie|proxy-.*|sec-.*|mcp-.*|accept|content-type)$/i.test(
				name,
			)
		) {
			throw new TypeError(
				'Choose a valid authentication header name.',
			);
		}

		return new Headers({ [name.toLowerCase()]: connection.key });
	}

	if (auth !== 'bearer')
		throw new TypeError(
			'Choose bearer, header or no authentication.',
		);

	return new Headers({ authorization: `Bearer ${connection.key}` });
}

const connection_timeout_ms = 60_000;

/** Service requests have a deadline over the entire response. */
export function guarded_fetch(
	url: RequestInfo | URL,
	init: RequestInit = {},
) {
	return checked_fetch(
		url,
		init,
		AbortSignal.timeout(connection_timeout_ms),
	);
}

/** Model streams may take longer than the deadline while bytes keep arriving. */
export async function streaming_fetch(
	url: RequestInfo | URL,
	init: RequestInit = {},
) {
	const idle = new AbortController();

	const timer = setTimeout(
		() =>
			idle.abort(
				new DOMException(
					'Model stream timed out waiting for data.',
					'TimeoutError',
				),
			),
		connection_timeout_ms,
	);

	timer.unref();

	try {
		const response = await checked_fetch(url, init, idle.signal);

		if (!response.body) {
			clearTimeout(timer);

			return response;
		}

		timer.refresh();

		const stream = new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				if (chunk.byteLength) timer.refresh();
				controller.enqueue(chunk);
			},
		});

		// pipeTo propagates errors to the reader and reader cancellation to fetch.
		// Observe its completion only to release the timer.
		void response.body
			.pipeTo(stream.writable, { signal: idle.signal })
			.then(
				() => clearTimeout(timer),
				() => clearTimeout(timer),
			);

		return new Response(stream.readable, response);
	} catch (error) {
		clearTimeout(timer);
		idle.signal.throwIfAborted();
		throw error;
	}
}

/** No redirect is followed, including same-origin redirects to another route. */
async function checked_fetch(
	url: RequestInfo | URL,
	init: RequestInit,
	deadline: AbortSignal,
): Promise<Response> {
	try {
		const signal =
			init.signal ??
			(url instanceof Request ? url.signal : undefined);

		const response = await fetch(url, {
			...init,
			redirect: 'error',
			signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
		});

		if (!response.ok) {
			await response.body?.cancel();
			throw new Error(
				`Connection request failed (HTTP ${response.status}).`,
			);
		}

		return response;
	} catch (error) {
		if (
			error instanceof Error &&
			/^Connection request failed \(HTTP \d{3}\)\.$/.test(
				error.message,
			)
		)
			throw error;
		throw new Error(
			'Connection request failed, was redirected or was cancelled.',
		);
	}
}

function redact_text(value: string, key: string) {
	let redacted = value;

	for (const secret of new Set([
		key,
		encodeURIComponent(key),
		Buffer.from(key).toString('base64'),
	]))
		redacted = redacted.split(secret).join('[redacted]');

	return redacted;
}

/** Upstreams can echo authentication in successful responses too. */
export function redact(value: JsonValue, key?: string): JsonValue {
	if (!key) return value;

	if (v.is(v.string(), value)) return redact_text(value, key);

	if (Array.isArray(value))
		return value.map((item) => redact(item, key));

	if (v.is(v.record(v.string(), json_value), value)) {
		return Object.fromEntries(
			Object.entries(value).map(([name, item]) => [
				redact_text(name, key),
				redact(item, key),
			]),
		);
	}

	return value;
}

export async function response_text(
	response: Response,
): Promise<string> {
	const reader = response.body?.getReader();

	if (!reader) return '';
	const parts: Uint8Array[] = [];
	let size = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();

			if (done) return Buffer.concat(parts).toString('utf8');
			size += value.length;

			if (size > 16 * 1024 * 1024)
				throw new Error('Connection response is too large.');
			parts.push(value);
		}
	} finally {
		await reader.cancel().catch(() => {});
	}
}

type ServiceRequest = {
	method: string;
	path: string;
	body?: unknown;
};

const http_methods = [
	'GET',
	'HEAD',
	'POST',
	'PUT',
	'PATCH',
	'DELETE',
	'OPTIONS',
];

/** The connection's endpoint with the path joined on by one slash. */
function request_url(base: URL, path: string) {
	return path
		? new URL(
				base.href.replace(/\/$/, '') + '/' + path.replace(/^\//, ''),
			)
		: base;
}

/**
 * Throws unless the request is within the repositories a GitHub
 * connection was given, and is not one that renames, transfers or
 * deletes a repository.
 */
function check_selected_repositories(
	repositories: readonly string[],
	method: string,
	url: URL,
) {
	const match = /^\/repos\/([^/]+\/[^/]+)(?:\/|$)/.exec(
		decodeURIComponent(url.pathname),
	);

	if (
		!match ||
		!repositories.some(
			(repo) => repo.toLowerCase() === match[1]!.toLowerCase(),
		)
	) {
		throw new TypeError(
			'This GitHub request is outside the selected repositories.',
		);
	}

	// Renaming/transferring a repository changes the identity behind the grant.
	if (
		method !== 'GET' &&
		method !== 'HEAD' &&
		(/^\/repos\/[^/]+\/[^/]+\/?$/.test(url.pathname) ||
			/\/transfer\/?$/.test(url.pathname))
	) {
		throw new TypeError(
			'Repository administration is unavailable with selected repositories.',
		);
	}
}

/** The credential and headers, and a JSON body when the method takes one. */
function request_options(
	connection: ServiceTransport,
	method: string,
	request: ServiceRequest,
	signal: AbortSignal | undefined,
) {
	const headers = auth_headers(connection);
	headers.set('accept', 'application/json');
	headers.set('user-agent', 'werker');

	const options: RequestInit = { method, headers };

	if (
		request.body !== undefined &&
		method !== 'GET' &&
		method !== 'HEAD'
	) {
		headers.set('content-type', 'application/json');
		options.body = JSON.stringify(request.body);
	}

	if (signal) options.signal = signal;

	return options;
}

/** A reply's text as JSON; as it is when it is not JSON; null when empty. */
function response_body(content: string): JsonValue {
	try {
		return content ? v.parse(json_value, JSON.parse(content)) : null;
	} catch {
		/* Text APIs are supported too. */
		return content || null;
	}
}

/** Whether a failure's message is one of ours, safe to pass on. */
const is_safe_failure = (error: Error) =>
	/^Connection request failed \(HTTP \d{3}\)\.$/.test(
		error.message,
	) || error.message === 'Connection response is too large.';

export async function service_request(
	connection: ServiceTransport,
	request: ServiceRequest,
	signal?: AbortSignal,
): Promise<JsonValue> {
	if (!['github', 'http'].includes(connection.adapter))
		throw new TypeError(
			'This connection does not support HTTP API requests.',
		);
	relative_path(request.path);

	const url = request_url(
		connection_endpoint(connection),
		request.path,
	);

	const method = request.method.toUpperCase();

	if (!http_methods.includes(method))
		throw new TypeError('Unsupported HTTP method.');
	const repositories = connection.config.repositories;

	if (connection.adapter === 'github' && repositories?.length)
		check_selected_repositories(repositories, method, url);

	try {
		const response = await guarded_fetch(
			url,
			request_options(connection, method, request, signal),
		);

		const content = await response_text(response);

		return {
			status: response.status,
			body: redact(response_body(content), connection.key),
		};
	} catch (error) {
		if (error instanceof Error && is_safe_failure(error)) throw error;
		throw new Error('Connection request failed.');
	}
}
