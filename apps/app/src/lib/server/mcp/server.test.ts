import type { JsonValue } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ run_script: vi.fn() }));

vi.mock('@werkerai/scripts', async (original) => ({
	...(await original<typeof import('@werkerai/scripts')>()),
	run_script: mocks.run_script,
}));

vi.mock('#lib/server/api/api.js', () => ({}));

import type { KeyScope } from '#lib/server/api/api.js';
import { respond_mcp } from './server.js';

const scope = (
	can_write: boolean,
	can_answer = false,
	user_id = 'ada',
): KeyScope => ({
	// SAFETY: no operation here reaches the database.
	db: {} as KeyScope['db'],
	projects_dir: '/projects',
	caller: {
		user_id,
		email: 'ada@example.test',
		membership: {
			workspace_id: 'workspace-a',
			workspace_name: 'One',
			role: 'owner',
			overrides: [],
		},
		client: 'mcp',
		key: { id: 'key-id', start: 'wk_abc', can_write, can_answer },
	},
});

type Reply = {
	result?: {
		tools?: { name: string }[];
		content?: { text: string }[];
		isError?: boolean;
		instructions?: string;
	};
	error?: { message: string };
};

/** The reply in a response, which is a stream of one message. */
async function reply(response: Response | null): Promise<Reply> {
	const text = (await response?.text()) ?? '';
	const data = /^data: (.*)$/m.exec(text)?.[1] ?? text;

	return JSON.parse(data);
}

type Message = {
	method: string;
	params: Record<string, JsonValue>;
};

const post = (
	body: Message,
	as: KeyScope,
	headers: Record<string, string> = {},
	signal?: AbortSignal,
) =>
	respond_mcp(
		new Request('https://werker.example/mcp', {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'application/json, text/event-stream',
				...headers,
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }),
			signal: signal ?? null,
		}),
		as,
	);

const meta = {
	'io.modelcontextprotocol/protocolVersion': '2026-07-28',
	'io.modelcontextprotocol/clientCapabilities': {},
	'io.modelcontextprotocol/clientInfo': {
		name: 'test',
		version: '1',
	},
};

/** A request as MCP 2026-07-28 makes it: no session. */
const ask = (
	method: string,
	params: { name?: string; arguments?: Record<string, JsonValue> },
	as: KeyScope,
	signal?: AbortSignal,
) =>
	post(
		{ method, params: { ...params, _meta: meta } },
		as,
		{
			'mcp-protocol-version': '2026-07-28',
			'mcp-method': method,
			...(params.name && { 'mcp-name': params.name }),
		},
		signal,
	);

const call = (
	name: string,
	input: Record<string, JsonValue>,
	as: KeyScope,
) => ask('tools/call', { name, arguments: input }, as);

beforeEach(() => {
	mocks.run_script.mockReset();
	mocks.run_script.mockResolvedValue({
		ok: true,
		value: 2,
		output: [],
	});
});

const names = async (as: KeyScope) =>
	(await reply(await ask('tools/list', {}, as))).result?.tools?.map(
		({ name }) => name,
	);

test('a key that only reads is not offered the tool that writes', async () => {
	expect(await names(scope(false))).toEqual(['docs', 'read']);
	expect(await names(scope(true))).toEqual(['docs', 'read', 'write']);
});

test('docs lists the functions, and types the ones asked for', async () => {
	const all = await reply(await call('docs', {}, scope(false)));

	const some = await reply(
		await call('docs', { query: 'runs start' }, scope(false)),
	);

	expect(all.result?.content?.[0]?.text).toContain(
		'runs_list (read): ',
	);
	expect(some.result?.content?.[0]?.text).toContain('runs_start(');
	expect(some.result?.content?.[0]?.text).toContain('description');
	expect(some.result?.content?.[0]?.text).not.toContain(
		'projects_list',
	);
});

test('read offers a script only what reads', async () => {
	const answer = await reply(
		await call('read', { code: 'return 2' }, scope(true, true)),
	);

	expect(JSON.parse(answer.result?.content?.[0]?.text ?? '')).toEqual(
		{ result: 2 },
	);

	const { functions, owner } =
		mocks.run_script.mock.calls[0]?.[0] ?? {};

	expect(owner).toBe('ada');
	expect(functions).toContain('runs.list');
	expect(functions).not.toContain('runs.start');
	expect(functions).not.toContain('runs.answer');
});

test('write offers everything, and the operation still checks the key', async () => {
	await call('write', { code: 'return 2' }, scope(true));

	const request = mocks.run_script.mock.calls[0]?.[0];

	expect(request.functions).toContain('runs.start');
	await expect(
		request.call('runs.approve_brief', { run_id: 'x', resumes: 0 }),
	).rejects.toThrow('may not answer');
});

test('a key that only reads cannot call the tool that writes', async () => {
	const answer = await reply(
		await call('write', { code: 'return 2' }, scope(false)),
	);

	expect(answer.result?.isError).toBe(true);
	expect(mocks.run_script).not.toHaveBeenCalled();
});

test('a script that fails is an error, with what it said', async () => {
	mocks.run_script.mockResolvedValue({
		ok: false,
		error: 'x is not defined',
		output: ['here'],
	});

	const answer = await reply(
		await call('read', { code: 'x' }, scope(false)),
	);

	expect(answer.result?.isError).toBe(true);
	expect(JSON.parse(answer.result?.content?.[0]?.text ?? '')).toEqual(
		{ error: 'x is not defined', output: ['here'] },
	);
});

test('a long result is cut short and says so', async () => {
	mocks.run_script.mockResolvedValue({
		ok: true,
		value: 'x'.repeat(100_000),
		output: [],
	});

	const answer = await reply(
		await call('read', { code: 'return 1' }, scope(false)),
	);

	expect(answer.result?.content?.[0]?.text.length).toBeLessThan(
		61_000,
	);
	expect(answer.result?.content?.[0]?.text).toContain('Return less');
});

test('two requests at once keep their own keys', async () => {
	const owners: string[] = [];

	mocks.run_script.mockImplementation(async ({ owner }) => {
		await new Promise((done) => setTimeout(done, 5));
		owners.push(owner);

		return { ok: true, value: owner, output: [] };
	});

	const answers = await Promise.all(
		['ada', 'bo'].map(async (user) =>
			reply(
				await call(
					'read',
					{ code: 'return 1' },
					scope(true, false, user),
				),
			),
		),
	);

	expect(
		answers.map(
			({ result }) =>
				JSON.parse(result?.content?.[0]?.text ?? '{}').result,
		),
	).toEqual(['ada', 'bo']);
	expect(owners).toHaveLength(2);
});

test('a client that goes away stops its script, and breaks nothing', async () => {
	const leaving = new AbortController();
	let seen: AbortSignal | undefined;

	mocks.run_script.mockImplementation(
		({ signal }) =>
			new Promise((settle) => {
				seen = signal;
				signal?.addEventListener('abort', () =>
					settle({ ok: false, error: 'Stopped.', output: [] }),
				);
			}),
	);

	const response = await ask(
		'tools/call',
		{ name: 'read', arguments: { code: 'return 1' } },
		scope(false),
		leaving.signal,
	);

	await vi.waitFor(() => expect(seen).toBeDefined());
	leaving.abort();
	await response?.body?.cancel().catch(() => {});
	await vi.waitFor(() => expect(seen?.aborted).toBe(true));

	// The server still answers the next one.
	expect(await names(scope(false))).toEqual(['docs', 'read']);
});

test('a client from before sessions went still works, and one it never saw does too', async () => {
	const started = await post(
		{
			method: 'initialize',
			params: {
				protocolVersion: '2025-06-18',
				capabilities: {},
				clientInfo: { name: 'old', version: '1' },
			},
		},
		scope(false),
	);

	expect((await reply(started)).result?.instructions).toContain(
		'Werker',
	);

	// As after a restart: the session is not one this process made.
	const listed = await post(
		{ method: 'tools/list', params: {} },
		scope(true),
		{
			'mcp-session-id': 'from-before-a-restart',
			'mcp-protocol-version': '2025-06-18',
		},
	);

	expect(
		(await reply(listed)).result?.tools?.map(({ name }) => name),
	).toEqual(['docs', 'read', 'write']);
});

test('a page in a browser is refused, whatever key it found', async () => {
	const response = await post(
		{ method: 'tools/list', params: {} },
		scope(true),
		{ origin: 'https://elsewhere.example' },
	);

	expect(response?.status).toBe(403);
});
