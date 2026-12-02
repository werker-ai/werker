import {
	map,
	obj,
	opt,
	str,
	unknown,
} from '@earendil-works/pi-schema';
import {
	mcp_call_tool,
	mcp_list_tools,
	service_request,
	type ServiceTransport,
} from '@werkerai/connections';
import type { JsonValue } from '@werkerai/domain';
import { adapter_tools } from '@werkerai/rules';
import * as v from 'valibot';
import { define_tool } from './define.ts';

/**
 * How a run's sandbox reaches GitHub with Git: through the gateway,
 * or with the provider's own proxy adding the run's GitHub App token.
 */
export type GitRoute = 'gateway' | 'provider';

/** A service's reply carries its HTTP status. */
const with_status = v.looseObject({ status: v.number() });

export type RuntimeConnection = ServiceTransport & {
	id: string;
	name: string;
};

/** Only workspace-scoped rows enter here; tools accept IDs, never endpoints or keys. */
/** One call a run made to a connected service, for the audit log. */
export type ServiceCall = {
	tool: 'connection_request' | 'mcp_call_tool';
	connection: RuntimeConnection;
	/** The method and path, or the MCP tool's name. Never a body. */
	what: string;
	/** The HTTP status, when the service answered with one. */
	status: number | null;
	failed: boolean;
	duration_ms: number;
};

type Load = () => Promise<readonly RuntimeConnection[]>;

type OnCall = ((call: ServiceCall) => void) | undefined;

/** Runs a call to a service and reports it, however it ends. */
export async function reported<Value>(
	on_call: OnCall,
	call: Pick<ServiceCall, 'tool' | 'connection' | 'what'>,
	work: () => Promise<Value>,
	status_of: (value: Value) => number | null = () => null,
) {
	const started = Date.now();
	let status: number | null = null;
	let failed = true;

	try {
		const value = await work();

		status = status_of(value);
		failed = false;

		return value;
	} finally {
		on_call?.({
			tool: call.tool,
			connection: call.connection,
			what: call.what,
			status,
			failed,
			duration_ms: Date.now() - started,
		});
	}
}

/** The run's connection with this ID, if its adapter is one of these. */
async function find(
	load: Load,
	id: string,
	adapters: readonly string[],
) {
	const connection = (await load()).find(
		(item) => item.id === id && adapters.includes(item.adapter),
	);

	if (!connection)
		throw new Error('This connection is not available to this run.');

	return connection;
}

const output = (value: JsonValue) => {
	return {
		output: [{ type: 'text' as const, text: JSON.stringify(value) }],
		structuredOutput: value,
	};
};

/** The HTTP status of a service's reply, when it carries one. */
export function status_of(reply: JsonValue) {
	const answered = v.safeParse(with_status, reply);

	return answered.success ? answered.output.status : null;
}

const list_tool = (load: Load) =>
	define_tool({
		name: 'connections_list',
		description:
			'List this workspace’s service connections and repository selection. Returns IDs and metadata only, never credentials. Use connection_request for GitHub/HTTP and mcp_list_tools/mcp_call_tool for MCP.',
		parameters: obj({}),
		structuredOutputSchema: unknown(),
		callers: ['tools'],
		replay: 'safe',
		execute: async () =>
			output(
				(await load()).map(
					({ id, adapter, name, base_url, config }) => ({
						id,
						adapter,
						name,
						base_url: base_url ?? null,
						config: {
							auth: config.auth ?? 'bearer',
							header_name: config.header_name ?? null,
							repositories: [...(config.repositories ?? [])],
						},
					}),
				),
			),
	});

const request_tool = (load: Load, on_call: OnCall) =>
	define_tool({
		name: 'connection_request',
		description:
			'Call a saved GitHub or HTTP API by connection_id, method and path relative to its configured endpoint. Optional body is JSON. Returns {status, body}. Restricted GitHub connections only allow /repos/owner/repo/... in selected repositories. No redirects or automatic mutation retries.',
		parameters: obj({
			connection_id: str(),
			method: str(),
			path: str(),
			body: opt(unknown()),
		}),
		structuredOutputSchema: unknown(),
		callers: ['tools'],
		execute: async (args, _api, context) => {
			const connection = await find(load, args.connection_id, [
				'github',
				'http',
			]);

			return output(
				await reported(
					on_call,
					{
						tool: 'connection_request',
						connection,
						what: `${args.method.toUpperCase()} ${args.path.split('?')[0] ?? ''}`,
					},
					() =>
						service_request(connection, args, context.abortSignal),
					status_of,
				),
			);
		},
	});

const list_mcp_tool = (load: Load) =>
	define_tool({
		name: 'mcp_list_tools',
		description:
			'Discover tool names, descriptions and input schemas from a saved remote MCP connection.',
		parameters: obj({ connection_id: str() }),
		structuredOutputSchema: unknown(),
		callers: ['tools'],
		replay: 'safe',
		execute: async (args, _api, context) =>
			output(
				await mcp_list_tools(
					await find(load, args.connection_id, ['mcp']),
					context.abortSignal,
				),
			),
	});

const call_mcp_tool = (load: Load, on_call: OnCall) =>
	define_tool({
		name: 'mcp_call_tool',
		description:
			'Call a discovered remote MCP tool by connection_id and name, passing its arguments. Can mutate external state. Interrupted calls are not automatically retried.',
		parameters: obj({
			connection_id: str(),
			name: str(),
			arguments: map(unknown()),
		}),
		structuredOutputSchema: unknown(),
		callers: ['tools'],
		execute: async (args, _api, context) => {
			const connection = await find(load, args.connection_id, [
				'mcp',
			]);

			return output(
				await reported(
					on_call,
					{ tool: 'mcp_call_tool', connection, what: args.name },
					() =>
						mcp_call_tool(
							connection,
							args.name,
							args.arguments,
							context.abortSignal,
						),
				),
			);
		},
	});

/**
 * Git commands for a sandbox whose provider adds the GitHub token:
 * plain GitHub URLs, and nothing secret in the sandbox. Only a GitHub
 * App connection is granted, and only when it is the workspace's one.
 */
function provider_git_instructions(
	connection: RuntimeConnection,
	connections: readonly RuntimeConnection[],
	repository: string,
) {
	if (!connection.config.app)
		throw new Error(
			'In this sandbox, Git works only through a GitHub App connection.',
		);

	const apps = connections.filter(
		(each) => each.adapter === 'github' && each.config.app,
	);

	if (apps.length > 1)
		throw new Error(
			'The workspace has more than one GitHub App connection, and this sandbox can hold one GitHub token, so Git is off until there is one.',
		);

	// Docker's proxy adds the token whatever is sent; Daytona's swaps the
	// placeholder in GH_TOKEN, also inside Basic credentials. This URL
	// works with both. The clone keeps the placeholder, never the token.
	const url = `https://x-access-token:$GH_TOKEN@github.com/${repository}.git`;

	return {
		clone: `git clone "${url}"`,
		fetch: 'git -C <working-directory> fetch origin',
		push: 'git -C <working-directory> push origin HEAD',
		note: 'Run in the sandbox. Replace <working-directory> with the clone directory. The sandbox provider swaps the GitHub token for the placeholder in GH_TOKEN on the way out; do not set other credentials or print GH_TOKEN. If Git reports a certificate error, the provider’s proxy certificate is not trusted: set GIT_SSL_CAINFO to it (Docker Cloud Sandboxes: /etc/ssl/certs/credentials-proxy-ca.crt).',
	};
}

/**
 * The Git commands for one of a connection's repositories, by the
 * sandbox's route to GitHub. Throws when the name is not owner/repo,
 * or the connection is limited to other repositories.
 */
function git_instructions(
	connection: RuntimeConnection,
	connections: readonly RuntimeConnection[],
	repository: string,
	route: GitRoute,
) {
	if (
		!/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repository) ||
		['.', '..'].includes(repository.split('/')[1]!)
	)
		throw new Error('Use a repository name in owner/repo form.');
	const selected = connection.config.repositories ?? [];

	if (
		selected.length &&
		!selected.some(
			(repo) => repo.toLowerCase() === repository.toLowerCase(),
		)
	)
		throw new Error(
			'This repository is not selected for the connection.',
		);

	if (route === 'provider')
		return provider_git_instructions(
			connection,
			connections,
			repository,
		);

	const path = `/v1/git/${connection.id}/${repository}.git`;

	const command =
		'git -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-id: $WERKER_RUN_ID" -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-token: $WERKER_RUN_TOKEN" -c http.followRedirects=false';

	return {
		path,
		clone: `${command} clone "$WERKER_GATEWAY${path}"`,
		fetch: `${command} -C <working-directory> fetch origin`,
		push: `${command} -C <working-directory> push origin HEAD`,
		note: 'Run in the sandbox. Replace <working-directory> with the clone directory. Never print the run token.',
	};
}

const git_descriptions = {
	gateway:
		'Get a Git smart HTTP gateway URL and shell commands for cloning, fetching and pushing a selected GitHub repository. Run the commands with tools.shell. Only the short-lived run grant is in the sandbox; the GitHub token remains in the gateway. Use the authenticated Git command prefix for every fetch/push too.',
	provider:
		'Get shell commands for cloning, fetching and pushing a selected GitHub repository. Run them with tools.shell. The sandbox provider adds the GitHub token on the way out; the sandbox never holds it.',
} satisfies Record<GitRoute, string>;

const git_tool = (load: Load, route: GitRoute) =>
	define_tool({
		name: 'github_git',
		description: git_descriptions[route],
		parameters: obj({ connection_id: str(), repository: str() }),
		structuredOutputSchema: unknown(),
		callers: ['tools'],
		replay: 'safe',
		execute: async (args) => {
			const connections = await load();

			return output(
				git_instructions(
					await find(async () => connections, args.connection_id, [
						'github',
					]),
					connections,
					args.repository,
					route,
				),
			);
		},
	});

/**
 * The service tools a run is offered. Each call looks its connection
 * up again with `load`, so it uses the current credentials; `on_call`
 * hears of every call made to a service.
 */
export function service_tools(
	connections: readonly RuntimeConnection[],
	permits: (name: string) => boolean,
	/** How the sandbox reaches GitHub with Git; null: no Git. */
	git: GitRoute | null,
	load: Load = async () => connections,
	on_call?: (call: ServiceCall) => void,
) {
	// Which of them a run gets is the registry's answer for its
	// connections' adapters; Git also needs a route from the sandbox.
	const given = new Set<string>(
		connections.flatMap((connection) =>
			adapter_tools(connection.adapter),
		),
	);

	return [
		list_tool(load),
		request_tool(load, on_call),
		list_mcp_tool(load),
		call_mcp_tool(load, on_call),
		git_tool(load, git ?? 'gateway'),
	].filter(
		(tool) =>
			given.has(tool.name) &&
			(tool.name !== 'github_git' || git !== null) &&
			permits(tool.name),
	);
}
