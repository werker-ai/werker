import type { JsonValue } from '@werkerai/domain';
import * as v from 'valibot';
import {
	auth_headers,
	connection_endpoint,
	guarded_fetch,
	json_value,
	redact,
	response_text,
	type ServiceTransport,
} from './transport.ts';

const rpc_message = v.object({
	jsonrpc: v.literal('2.0'),
	id: v.optional(v.union([v.number(), v.string(), v.null()])),
	result: v.optional(json_value),
	error: v.optional(json_value),
});

const initialization = v.object({
	protocolVersion: v.picklist(['2025-06-18', '2025-03-26']),
});

const tool_listing = v.object({
	tools: v.array(json_value),
	nextCursor: v.optional(v.string()),
});

type McpArguments = Record<string, JsonValue>;

type RpcRequest = {
	jsonrpc: '2.0';
	method: string;
	id?: number;
	params?: McpArguments;
};

/** Consume a JSON reply or just the matching SSE reply, not a long-lived stream. */
async function rpc_result(
	response: Response,
	id: number,
): Promise<JsonValue> {
	const result = (message: v.InferOutput<typeof rpc_message>) => {
		if (message.id !== id) return undefined;

		if (message.error !== undefined)
			throw new Error('Remote MCP request failed.');

		if (message.result === undefined)
			throw new Error('Invalid remote MCP response.');

		return { value: message.result };
	};

	if (
		!response.headers
			.get('content-type')
			?.includes('text/event-stream')
	) {
		const found = result(
			v.parse(rpc_message, JSON.parse(await response_text(response))),
		);

		if (!found) throw new Error('Invalid remote MCP response.');

		return found.value;
	}

	const reader = response.body?.getReader();

	if (!reader) throw new Error('Invalid remote MCP response.');
	const decoder = new TextDecoder();
	let pending = '';
	let bytes = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();

			if (done)
				throw new Error('Remote MCP stream ended without a result.');
			bytes += value.length;

			if (bytes > 16 * 1024 * 1024)
				throw new Error('Remote MCP response is too large.');
			pending += decoder.decode(value, { stream: true });
			let boundary: RegExpExecArray | null;

			while ((boundary = /\r?\n\r?\n/.exec(pending))) {
				const event = pending.slice(0, boundary.index);
				pending = pending.slice(boundary.index + boundary[0].length);

				const data = event
					.split(/\r?\n/)
					.filter((line) => line.startsWith('data:'))
					.map((line) => line.slice(5).replace(/^ /, ''))
					.join('\n');

				if (!data) continue;
				const found = result(v.parse(rpc_message, JSON.parse(data)));

				if (found) return found.value;
			}
		}
	} finally {
		await reader.cancel().catch(() => {});
	}
}

/** Each operation owns its session. Never reconnect/retry an interrupted mutation. */
async function with_mcp(
	connection: ServiceTransport,
	operation: (
		call: (
			method: string,
			params: McpArguments,
		) => Promise<JsonValue>,
	) => Promise<JsonValue>,
	signal?: AbortSignal,
): Promise<JsonValue> {
	if (connection.adapter !== 'mcp')
		throw new TypeError('Choose a remote MCP connection.');
	const url = connection_endpoint(connection);

	const headers = auth_headers(connection);
	headers.set('accept', 'application/json, text/event-stream');
	headers.set('content-type', 'application/json');

	let session: string | null = null;
	let version: string | null = null;
	let id = 0;

	const request = async (
		method: string,
		params?: McpArguments,
		notification = false,
	) => {
		const next = ++id;

		const request_headers = new Headers(headers);

		if (session) request_headers.set('mcp-session-id', session);

		if (version) request_headers.set('mcp-protocol-version', version);

		const body: RpcRequest = { jsonrpc: '2.0', method };

		if (!notification) body.id = next;

		if (params) body.params = params;

		const options: RequestInit = {
			method: 'POST',
			headers: request_headers,
			body: JSON.stringify(body),
		};

		if (signal) options.signal = signal;
		const response = await guarded_fetch(url, options);

		session = response.headers.get('mcp-session-id') ?? session;

		if (notification) {
			await response.body?.cancel();

			return null;
		}

		return rpc_result(response, next);
	};

	try {
		const initialized = v.parse(
			initialization,
			await request('initialize', {
				protocolVersion: '2025-06-18',
				capabilities: {},
				clientInfo: { name: 'werker', version: '1.0.0' },
			}),
		);

		version = initialized.protocolVersion;
		await request('notifications/initialized', undefined, true);

		return redact(await operation(request), connection.key);
	} catch {
		throw new Error(
			'Remote MCP request failed, was redirected or was cancelled. Check the endpoint and credentials.',
		);
	} finally {
		if (session) {
			// Session cleanup is best-effort; failure must not replay a completed call.
			const cleanup_headers = new Headers(headers);
			cleanup_headers.set('mcp-session-id', session);

			if (version)
				cleanup_headers.set('mcp-protocol-version', version);
			await guarded_fetch(url, {
				method: 'DELETE',
				headers: cleanup_headers,
				signal: AbortSignal.timeout(5_000),
			})
				.then((response) => response.body?.cancel())
				.catch(() => {});
		}
	}
}

export function mcp_list_tools(
	connection: ServiceTransport,
	signal?: AbortSignal,
): Promise<JsonValue> {
	return with_mcp(
		connection,
		async (call) => {
			const tools: JsonValue[] = [];
			let cursor: string | undefined;

			for (let page = 0; page < 20; page++) {
				const listed = v.parse(
					tool_listing,
					await call('tools/list', cursor ? { cursor } : {}),
				);

				tools.push(...listed.tools);

				if (!listed.nextCursor) return { tools };
				cursor = listed.nextCursor;
			}

			throw new Error('Remote MCP tool listing has too many pages.');
		},
		signal,
	);
}

export function mcp_call_tool(
	connection: ServiceTransport,
	name: string,
	// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Public tool arguments enter the JSON schema boundary below.
	args: Record<string, unknown>,
	signal?: AbortSignal,
): Promise<JsonValue> {
	return with_mcp(
		connection,
		async (call) => {
			const result = await call('tools/call', {
				name,
				arguments: v.parse(v.record(v.string(), json_value), args),
			});

			if (
				!v.is(v.record(v.string(), json_value), result) ||
				result.isError
			)
				throw new Error('Remote MCP tool failed.');

			return result;
		},
		signal,
	);
}
