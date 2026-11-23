import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import {
	mcp_call_tool,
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
	const tools = service_tools(connections, () => true, true);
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
			true,
		).map((tool) => tool.name),
	).toEqual(['connections_list']);
	expect(
		service_tools(connections, () => true, false).map(
			(tool) => tool.name,
		),
	).not.toContain('github_git');
});

test('lists metadata without credentials and rejects another tenant’s connection ID', async () => {
	const tools = service_tools(connections, () => true, false);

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
				{ ...args, connection_id: 'another-tenant' },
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
		false,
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
	const tool = service_tools(connections, () => true, false).find(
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
	const tool = service_tools(connections, () => true, true).find(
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
		false,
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
