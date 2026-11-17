import type { JsonValue } from '@werkerai/domain';
import { afterEach, expect, test, vi } from 'vitest';
import { check_connection } from './managed.ts';
import { mcp_call_tool, mcp_list_tools } from './mcp.ts';

const key = 'mcp-fixture-secret';

const connection = {
	adapter: 'mcp',
	base_url: 'https://mcp.example/tools',
	key,
	config: {},
};

const rpc = (id: number, result: JsonValue, session?: string) => {
	const headers = new Headers({ 'content-type': 'application/json' });

	if (session) headers.set('mcp-session-id', session);

	return new Response(
		JSON.stringify({ jsonrpc: '2.0', id, result }),
		{ headers },
	);
};

const initialized = () =>
	rpc(
		1,
		{
			protocolVersion: '2025-06-18',
			capabilities: { tools: {} },
			serverInfo: { name: 'fixture', version: '1' },
		},
		'session-fixture',
	);

afterEach(() => vi.unstubAllGlobals());

test('initializes, acknowledges, paginates discovery and closes a remote session', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValueOnce(initialized())
		.mockResolvedValueOnce(new Response(null, { status: 202 }))
		.mockResolvedValueOnce(
			rpc(3, {
				tools: [{ name: 'first', inputSchema: { type: 'object' } }],
				nextCursor: 'next',
			}),
		)
		.mockResolvedValueOnce(
			rpc(4, { tools: [{ name: 'second', description: key }] }),
		)
		.mockResolvedValueOnce(new Response(null, { status: 204 }));

	vi.stubGlobal('fetch', fetch_mock);
	expect(await mcp_list_tools(connection)).toEqual({
		tools: [
			{ name: 'first', inputSchema: { type: 'object' } },
			{ name: 'second', description: '[redacted]' },
		],
	});
	expect(JSON.parse(fetch_mock.mock.calls[1]?.[1]?.body)).toEqual({
		jsonrpc: '2.0',
		method: 'notifications/initialized',
	});
	expect(
		Object.fromEntries(
			new Headers(fetch_mock.mock.calls[2]?.[1]?.headers),
		),
	).toMatchObject({
		'mcp-session-id': 'session-fixture',
		'mcp-protocol-version': '2025-06-18',
		authorization: `Bearer ${key}`,
	});
	expect(
		JSON.parse(fetch_mock.mock.calls[3]?.[1]?.body).params,
	).toEqual({ cursor: 'next' });
	expect(fetch_mock.mock.calls[4]?.[1]?.method).toBe('DELETE');
	expect(
		fetch_mock.mock.calls.every(
			(call) => call[1].redirect === 'error',
		),
	).toBe(true);
});

test('reads an SSE tool response without waiting for the server to close its stream', async () => {
	let cancelled = false;

	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				new TextEncoder().encode(
					': heartbeat\r\n\r\nevent: message\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\r\n\r\n',
				),
			);
			controller.enqueue(
				new TextEncoder().encode(
					`data: ${JSON.stringify({ jsonrpc: '2.0', id: 3, result: { content: [{ type: 'text', text: key }] } })}\r\n\r\n`,
				),
			);
		},
		cancel() {
			cancelled = true;
		},
	});

	const fetch_mock = vi
		.fn()
		.mockResolvedValueOnce(initialized())
		.mockResolvedValueOnce(new Response(null, { status: 202 }))
		.mockResolvedValueOnce(
			new Response(stream, {
				headers: { 'content-type': 'text/event-stream' },
			}),
		)
		.mockResolvedValueOnce(new Response(null, { status: 204 }));

	vi.stubGlobal('fetch', fetch_mock);
	expect(
		await mcp_call_tool(connection, 'write', { value: 1 }),
	).toEqual({ content: [{ type: 'text', text: '[redacted]' }] });
	expect(cancelled).toBe(true);
	expect(
		JSON.parse(fetch_mock.mock.calls[2]?.[1]?.body),
	).toMatchObject({
		method: 'tools/call',
		params: { name: 'write', arguments: { value: 1 } },
	});
});

test('does not retry failed or interrupted tool mutations and sanitizes errors', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValueOnce(initialized())
		.mockResolvedValueOnce(new Response(null, { status: 202 }))
		.mockResolvedValueOnce(
			rpc(3, {
				isError: true,
				content: [{ type: 'text', text: key }],
			}),
		)
		.mockResolvedValueOnce(new Response(null, { status: 204 }));

	vi.stubGlobal('fetch', fetch_mock);
	await expect(
		mcp_call_tool(connection, 'mutate', {}),
	).rejects.not.toThrow(key);
	expect(
		fetch_mock.mock.calls.filter(
			(call) =>
				call[1].body &&
				JSON.parse(call[1].body).method === 'tools/call',
		),
	).toHaveLength(1);
});

test('MCP check reports failed protocol negotiation without upstream details', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn().mockResolvedValue(rpc(1, { protocolVersion: key })),
	);
	const result = await check_connection(connection);
	expect(result.ok).toBe(false);
	expect(JSON.stringify(result)).not.toContain(key);
});
