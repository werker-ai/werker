import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import {
	mcp_call_tool,
	mcp_list_tools,
	service_request,
} from '@werkerai/connections';
import { afterEach, expect, test, vi } from 'vitest';
import {
	service_tools,
	type RuntimeConnection,
	type ServiceCall,
} from './service-tools.ts';

vi.mock('@werkerai/connections', async (original) => ({
	...(await original<typeof import('@werkerai/connections')>()),
	service_request: vi.fn(async () => ({ status: 200, body: 'done' })),
	mcp_call_tool: vi.fn(async () => ({ content: [] })),
	mcp_list_tools: vi.fn(async () => [{ name: 'search' }]),
}));

const connections: RuntimeConnection[] = [
	{
		id: 'http',
		adapter: 'http',
		name: 'API',
		base_url: 'https://service.example',
		key: 'private-fixture',
		config: {},
	},
	{
		id: 'mcp',
		adapter: 'mcp',
		name: 'Tools',
		base_url: 'https://mcp.example',
		key: 'mcp-private',
		config: {},
	},
	{
		id: 'github',
		adapter: 'github',
		name: 'GitHub',
		key: 'github-private',
		config: { repositories: ['owner/selected'] },
	},
];

// SAFETY: these tool execute functions do not read the harness API; only the context signal.
const api = {} as ToolExecutionApi;

const args = {
	connection_id: 'http',
	method: 'POST',
	path: '/items',
	name: 'write',
	arguments: {},
	repository: 'owner/selected',
};

afterEach(() => vi.clearAllMocks());

test('registers only allowed tools and makes mutations non-replayable', () => {
	const tools = service_tools(connections, () => true, 'gateway');
	expect(tools.map((tool) => tool.name)).toEqual([
		'connections_list',
		'connection_request',
		'mcp_list_tools',
		'mcp_call_tool',
		'github_git',
	]);

	for (const name of ['connection_request', 'mcp_call_tool'])
		expect(
			tools.find((tool) => tool.name === name)?.replay,
		).toBeUndefined();
	expect(
		service_tools(
			connections,
			(name) => name === 'connections_list',
			'gateway',
		).map((tool) => tool.name),
	).toEqual(['connections_list']);
	expect(
		service_tools(connections, () => true, null).map(
			(tool) => tool.name,
		),
	).not.toContain('github_git');
});

test('lists metadata without credentials and rejects another workspace’s connection ID', async () => {
	const tools = service_tools(connections, () => true, null);

	const result = await tools
		.find((tool) => tool.name === 'connections_list')!
		.execute(args, api, BACKGROUND_CONTEXT);

	expect(result.structuredOutput).toMatchObject([
		{ id: 'http', name: 'API' },
		{ id: 'mcp' },
		{ id: 'github' },
	]);
	expect(JSON.stringify(result)).not.toContain('private');
	await expect(
		tools
			.find((tool) => tool.name === 'connection_request')!
			.execute(
				{ ...args, connection_id: 'another-workspace' },
				api,
				BACKGROUND_CONTEXT,
			),
	).rejects.toThrow('not available');
	expect(service_request).not.toHaveBeenCalled();
});

test('resolves current credentials on each call and refuses disconnected rows', async () => {
	let current = connections;

	const tools = service_tools(
		connections,
		() => true,
		null,
		async () => current,
	);

	const request = tools.find(
		(tool) => tool.name === 'connection_request',
	)!;

	current = [{ ...connections[0]!, key: 'replacement' }];
	await request.execute(args, api, BACKGROUND_CONTEXT);
	expect(service_request).toHaveBeenCalledWith(
		expect.objectContaining({ key: 'replacement' }),
		args,
		undefined,
	);
	current = [];
	await expect(
		request.execute(args, api, BACKGROUND_CONTEXT),
	).rejects.toThrow('not available');
	expect(service_request).toHaveBeenCalledTimes(1);
});

test('dispatches MCP only to a saved MCP connection', async () => {
	const tool = service_tools(connections, () => true, null).find(
		(item) => item.name === 'mcp_call_tool',
	)!;

	await tool.execute(
		{ ...args, connection_id: 'mcp' },
		api,
		BACKGROUND_CONTEXT,
	);
	expect(mcp_call_tool).toHaveBeenCalledWith(
		connections[1],
		'write',
		{},
		undefined,
	);
	await expect(
		tool.execute(args, api, BACKGROUND_CONTEXT),
	).rejects.toThrow('not available');
});

test('Git instructions contain only gateway/run references and enforce selection', async () => {
	const tool = service_tools(connections, () => true, 'gateway').find(
		(item) => item.name === 'github_git',
	)!;

	const result = await tool.execute(
		{ ...args, connection_id: 'github' },
		api,
		BACKGROUND_CONTEXT,
	);

	expect(JSON.stringify(result)).toContain('$WERKER_GATEWAY');
	expect(JSON.stringify(result)).toContain('$WERKER_RUN_TOKEN');
	expect(JSON.stringify(result)).not.toContain('github-private');
	await expect(
		tool.execute(
			{ ...args, connection_id: 'github', repository: 'owner/other' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('not selected');
});

test('reports each service call with its status, and a failed one as failed, never a body or key', async () => {
	const calls: ServiceCall[] = [];

	const tools = service_tools(
		connections,
		() => true,
		null,
		async () => connections,
		(call) => calls.push(call),
	);

	const request = tools.find(
		(tool) => tool.name === 'connection_request',
	)!;

	await request.execute(
		{ ...args, path: '/items?token=private', body: { secret: 'x' } },
		api,
		BACKGROUND_CONTEXT,
	);
	vi.mocked(service_request).mockRejectedValueOnce(new Error('down'));
	await expect(
		request.execute(args, api, BACKGROUND_CONTEXT),
	).rejects.toThrow('down');

	await tools
		.find((tool) => tool.name === 'mcp_call_tool')!
		.execute(
			{ ...args, connection_id: 'mcp' },
			api,
			BACKGROUND_CONTEXT,
		);

	expect(
		calls.map(({ tool, connection, what, status, failed }) => ({
			tool,
			connection: connection.id,
			what,
			status,
			failed,
		})),
	).toEqual([
		{
			tool: 'connection_request',
			connection: 'http',
			// The query string can hold a credential: only the path is kept.
			what: 'POST /items',
			status: 200,
			failed: false,
		},
		{
			tool: 'connection_request',
			connection: 'http',
			what: 'POST /items',
			status: null,
			failed: true,
		},
		{
			tool: 'mcp_call_tool',
			connection: 'mcp',
			what: 'write',
			status: null,
			failed: false,
		},
	]);
});

const tool_named = (
	name: string,
	given: readonly RuntimeConnection[] = connections,
) =>
	service_tools(given, () => true, 'gateway').find(
		(tool) => tool.name === name,
	)!;

test('each tool is offered exactly as defined', () => {
	expect(
		service_tools(connections, () => true, 'gateway').map((tool) => ({
			name: tool.name,
			description: tool.description,
			parameters: JSON.stringify(tool.parameters),
			structured: JSON.stringify(tool.structuredOutputSchema),
			callers: tool.callers,
			replay: tool.replay,
		})),
	).toMatchInlineSnapshot(`
		[
		  {
		    "callers": [
		      "tools",
		    ],
		    "description": "List this workspace’s service connections and repository selection. Returns IDs and metadata only, never credentials. Use connection_request for GitHub/HTTP and mcp_list_tools/mcp_call_tool for MCP.",
		    "name": "connections_list",
		    "parameters": "{"type":"object","properties":{},"additionalProperties":false}",
		    "replay": "safe",
		    "structured": "{}",
		  },
		  {
		    "callers": [
		      "tools",
		    ],
		    "description": "Call a saved GitHub or HTTP API by connection_id, method and path relative to its configured endpoint. Optional body is JSON. Returns {status, body}. Restricted GitHub connections only allow /repos/owner/repo/... in selected repositories. No redirects or automatic mutation retries.",
		    "name": "connection_request",
		    "parameters": "{"type":"object","properties":{"connection_id":{"type":"string"},"method":{"type":"string"},"path":{"type":"string"},"body":{}},"required":["connection_id","method","path"],"additionalProperties":false}",
		    "replay": undefined,
		    "structured": "{}",
		  },
		  {
		    "callers": [
		      "tools",
		    ],
		    "description": "Discover tool names, descriptions and input schemas from a saved remote MCP connection.",
		    "name": "mcp_list_tools",
		    "parameters": "{"type":"object","properties":{"connection_id":{"type":"string"}},"required":["connection_id"],"additionalProperties":false}",
		    "replay": "safe",
		    "structured": "{}",
		  },
		  {
		    "callers": [
		      "tools",
		    ],
		    "description": "Call a discovered remote MCP tool by connection_id and name, passing its arguments. Can mutate external state. Interrupted calls are not automatically retried.",
		    "name": "mcp_call_tool",
		    "parameters": "{"type":"object","properties":{"connection_id":{"type":"string"},"name":{"type":"string"},"arguments":{"type":"object","additionalProperties":{}}},"required":["connection_id","name","arguments"],"additionalProperties":false}",
		    "replay": undefined,
		    "structured": "{}",
		  },
		  {
		    "callers": [
		      "tools",
		    ],
		    "description": "Get a Git smart HTTP gateway URL and shell commands for cloning, fetching and pushing a selected GitHub repository. Run the commands with tools.shell. Only the short-lived run grant is in the sandbox; the GitHub token remains in the gateway. Use the authenticated Git command prefix for every fetch/push too.",
		    "name": "github_git",
		    "parameters": "{"type":"object","properties":{"connection_id":{"type":"string"},"repository":{"type":"string"}},"required":["connection_id","repository"],"additionalProperties":false}",
		    "replay": "safe",
		    "structured": "{}",
		  },
		]
	`);
});

test('a run gets only the tools its connections’ adapters give', () => {
	const names = (given: readonly RuntimeConnection[]) =>
		service_tools(given, () => true, 'gateway').map(
			(tool) => tool.name,
		);

	expect(names([])).toEqual([]);
	expect(names([connections[0]!])).toMatchInlineSnapshot(`
		[
		  "connections_list",
		  "connection_request",
		]
	`);
	expect(names([connections[1]!])).toMatchInlineSnapshot(`
		[
		  "connections_list",
		  "mcp_list_tools",
		  "mcp_call_tool",
		]
	`);
	expect(names([connections[2]!])).toMatchInlineSnapshot(`
		[
		  "connections_list",
		  "connection_request",
		  "github_git",
		]
	`);
});

test('the list gives each connection’s metadata with its defaults filled in', async () => {
	const result = await tool_named('connections_list').execute(
		args,
		api,
		BACKGROUND_CONTEXT,
	);

	const expected = [
		{
			id: 'http',
			adapter: 'http',
			name: 'API',
			base_url: 'https://service.example',
			config: { auth: 'bearer', header_name: null, repositories: [] },
		},
		{
			id: 'mcp',
			adapter: 'mcp',
			name: 'Tools',
			base_url: 'https://mcp.example',
			config: { auth: 'bearer', header_name: null, repositories: [] },
		},
		{
			id: 'github',
			adapter: 'github',
			name: 'GitHub',
			base_url: null,
			config: {
				auth: 'bearer',
				header_name: null,
				repositories: ['owner/selected'],
			},
		},
	];

	expect(result).toEqual({
		output: [{ type: 'text', text: JSON.stringify(expected) }],
		structuredOutput: expected,
	});
});

test('a request returns the service’s reply, and reports no status when the reply has none', async () => {
	const calls: ServiceCall[] = [];

	const request = service_tools(
		connections,
		() => true,
		null,
		undefined,
		(call) => calls.push(call),
	).find((tool) => tool.name === 'connection_request')!;

	const signal = new AbortController().signal;

	vi.mocked(service_request).mockResolvedValueOnce({
		status: 200,
		body: 'done',
	});

	const result = await request.execute(
		{ ...args, method: 'get', path: '' },
		api,
		{ ...BACKGROUND_CONTEXT, abortSignal: signal },
	);

	expect(result).toEqual({
		output: [{ type: 'text', text: '{"status":200,"body":"done"}' }],
		structuredOutput: { status: 200, body: 'done' },
	});
	expect(vi.mocked(service_request).mock.calls[0]?.[2]).toBe(signal);

	// SAFETY: a reply without a status, which the type does not allow.
	vi.mocked(service_request).mockResolvedValueOnce({} as never);
	await request.execute(args, api, BACKGROUND_CONTEXT);

	expect(calls.map(({ what, status }) => [what, status])).toEqual([
		['GET ', 200],
		['POST /items', null],
	]);
	expect(calls[0]?.duration_ms).toBeGreaterThanOrEqual(0);
});

test('a request is refused for a connection of another adapter, without a report', async () => {
	const calls: ServiceCall[] = [];

	const tools = service_tools(
		connections,
		() => true,
		'gateway',
		undefined,
		(call) => calls.push(call),
	);

	for (const [name, connection_id] of [
		['connection_request', 'mcp'],
		['mcp_list_tools', 'http'],
		['mcp_call_tool', 'github'],
		['github_git', 'http'],
	] as const)
		await expect(
			tools
				.find((tool) => tool.name === name)!
				.execute({ ...args, connection_id }, api, BACKGROUND_CONTEXT),
		).rejects.toThrow(
			'This connection is not available to this run.',
		);

	expect(calls).toEqual([]);
	expect(service_request).not.toHaveBeenCalled();
	expect(mcp_call_tool).not.toHaveBeenCalled();
});

test('a failed MCP call is reported as failed', async () => {
	const calls: ServiceCall[] = [];

	const tool = service_tools(
		connections,
		() => true,
		null,
		undefined,
		(call) => calls.push(call),
	).find((item) => item.name === 'mcp_call_tool')!;

	vi.mocked(mcp_call_tool).mockRejectedValueOnce(new Error('gone'));
	await expect(
		tool.execute(
			{ ...args, connection_id: 'mcp' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('gone');
	expect(calls).toMatchObject([
		{
			tool: 'mcp_call_tool',
			what: 'write',
			status: null,
			failed: true,
		},
	]);
});

test('MCP tools are listed from a saved MCP connection, with the current credentials', async () => {
	const signal = new AbortController().signal;

	const result = await tool_named('mcp_list_tools').execute(
		{ ...args, connection_id: 'mcp' },
		api,
		{ ...BACKGROUND_CONTEXT, abortSignal: signal },
	);

	expect(mcp_list_tools).toHaveBeenCalledExactlyOnceWith(
		connections[1],
		signal,
	);
	expect(result).toEqual({
		output: [{ type: 'text', text: '[{"name":"search"}]' }],
		structuredOutput: [{ name: 'search' }],
	});
});

test('Git instructions are the gateway path and the three commands', async () => {
	const result = await tool_named('github_git').execute(
		{
			...args,
			connection_id: 'github',
			repository: 'Owner/SELECTED',
		},
		api,
		BACKGROUND_CONTEXT,
	);

	expect(result.structuredOutput).toMatchInlineSnapshot(`
		{
		  "clone": "git -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-id: $WERKER_RUN_ID" -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-token: $WERKER_RUN_TOKEN" -c http.followRedirects=false clone "$WERKER_GATEWAY/v1/git/github/Owner/SELECTED.git"",
		  "fetch": "git -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-id: $WERKER_RUN_ID" -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-token: $WERKER_RUN_TOKEN" -c http.followRedirects=false -C <working-directory> fetch origin",
		  "note": "Run in the sandbox. Replace <working-directory> with the clone directory. Never print the run token.",
		  "path": "/v1/git/github/Owner/SELECTED.git",
		  "push": "git -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-id: $WERKER_RUN_ID" -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-token: $WERKER_RUN_TOKEN" -c http.followRedirects=false -C <working-directory> push origin HEAD",
		}
	`);
	expect(result.output).toEqual([
		{ type: 'text', text: JSON.stringify(result.structuredOutput) },
	]);
});

test('Git refuses a name that is not owner/repo, and allows any repository when none is selected', async () => {
	const open = [{ ...connections[2]!, config: {} }];
	const tool = tool_named('github_git', open);

	for (const repository of [
		'owner',
		'owner/repo/extra',
		'owner/..',
		'owner/.',
		'own er/repo',
		'',
	])
		await expect(
			tool.execute(
				{ ...args, connection_id: 'github', repository },
				api,
				BACKGROUND_CONTEXT,
			),
		).rejects.toThrow('Use a repository name in owner/repo form.');

	const result = await tool.execute(
		{ ...args, connection_id: 'github', repository: 'any/repo.js' },
		api,
		BACKGROUND_CONTEXT,
	);

	expect(result.structuredOutput).toMatchObject({
		path: '/v1/git/github/any/repo.js.git',
	});
	await expect(
		tool_named('github_git').execute(
			{ ...args, connection_id: 'github', repository: 'owner/other' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow(
		'This repository is not selected for the connection.',
	);
});

const app_connection: RuntimeConnection = {
	id: 'app',
	adapter: 'github',
	name: 'GitHub App',
	key: 'ghs_installation',
	config: {
		app: { id: 7, slug: 'werker-test' },
		repositories: ['owner/selected'],
	},
};

const provider_git = (given: readonly RuntimeConnection[]) =>
	service_tools(given, () => true, 'provider').find(
		(tool) => tool.name === 'github_git',
	)!;

test('on a sandbox whose provider adds the token, Git is plain GitHub URLs with no secret in them', async () => {
	const result = await provider_git([
		...connections,
		app_connection,
	]).execute(
		{ ...args, connection_id: 'app' },
		api,
		BACKGROUND_CONTEXT,
	);

	expect(result.structuredOutput).toMatchObject({
		clone:
			'git clone "https://x-access-token:$GH_TOKEN@github.com/owner/selected.git"',
		fetch: 'git -C <working-directory> fetch origin',
		push: 'git -C <working-directory> push origin HEAD',
	});
	expect(JSON.stringify(result)).not.toContain('ghs_installation');
	expect(JSON.stringify(result)).not.toContain('WERKER_GATEWAY');
});

test('on such a sandbox, Git refuses a personal token, a second App and an unselected repository', async () => {
	await expect(
		provider_git(connections).execute(
			{ ...args, connection_id: 'github' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('only through a GitHub App connection');

	await expect(
		provider_git([
			app_connection,
			{ ...app_connection, id: 'second-app' },
		]).execute(
			{ ...args, connection_id: 'app' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('more than one GitHub App connection');

	await expect(
		provider_git([app_connection]).execute(
			{ ...args, connection_id: 'app', repository: 'owner/other' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('not selected');
});
