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
import { define_tool } from './tool.ts';

/** A service's reply carries its HTTP status. */
const with_status = v.looseObject({ status: v.number() });

export type RuntimeConnection = ServiceTransport & {
	id: string;
	name: string;
};

/** Only tenant-scoped rows enter here; tools accept IDs, never endpoints or keys. */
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

export function service_tools(
	connections: readonly RuntimeConnection[],
	permits: (name: string) => boolean,
	git_available: boolean,
	load: () => Promise<readonly RuntimeConnection[]> = async () =>
		connections,
	on_call?: (call: ServiceCall) => void,
) {
	/** Runs a call to a service and reports it, however it ends. */
	const reported = async <Value>(
		tool: ServiceCall['tool'],
		connection: RuntimeConnection,
		what: string,
		work: () => Promise<Value>,
		status_of: (value: Value) => number | null = () => null,
	) => {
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
				tool,
				connection,
				what,
				status,
				failed,
				duration_ms: Date.now() - started,
			});
		}
	};

	const find = async (id: string, adapters: readonly string[]) => {
		const connection = (await load()).find(
			(item) => item.id === id && adapters.includes(item.adapter),
		);

		if (!connection)
			throw new Error(
				'This connection is not available to this run.',
			);

		return connection;
	};

	const output = (value: JsonValue) => {
		return {
			output: [
				{ type: 'text' as const, text: JSON.stringify(value) },
			],
			structuredOutput: value,
		};
	};

	const list = define_tool({
		name: 'connections_list',
		description:
			'List this tenant’s service connections and repository selection. Returns IDs and metadata only, never credentials. Use connection_request for GitHub/HTTP and mcp_list_tools/mcp_call_tool for MCP.',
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

	const request = define_tool({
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
			const connection = await find(args.connection_id, [
				'github',
				'http',
			]);

			return output(
				await reported(
					'connection_request',
					connection,
					`${args.method.toUpperCase()} ${args.path.split('?')[0] ?? ''}`,
					() =>
						service_request(connection, args, context.abortSignal),
					(reply) => {
						const answered = v.safeParse(with_status, reply);

						return answered.success ? answered.output.status : null;
					},
				),
			);
		},
	});

	const list_mcp = define_tool({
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
					await find(args.connection_id, ['mcp']),
					context.abortSignal,
				),
			),
	});

	const call_mcp = define_tool({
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
			const connection = await find(args.connection_id, ['mcp']);

			return output(
				await reported('mcp_call_tool', connection, args.name, () =>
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

	const git = define_tool({
		name: 'github_git',
		description:
			'Get a Git smart HTTP gateway URL and shell commands for cloning, fetching and pushing a selected GitHub repository. Run the commands with tools.shell. Only the short-lived run grant is in the sandbox; the GitHub token remains in the gateway. Use the authenticated Git command prefix for every fetch/push too.',
		parameters: obj({ connection_id: str(), repository: str() }),
		structuredOutputSchema: unknown(),
		callers: ['tools'],
		replay: 'safe',
		execute: async (args) => {
			const connection = await find(args.connection_id, ['github']);

			if (
				!/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(args.repository) ||
				['.', '..'].includes(args.repository.split('/')[1]!)
			)
				throw new Error('Use a repository name in owner/repo form.');
			const selected = connection.config.repositories ?? [];

			if (
				selected.length &&
				!selected.some(
					(repo) =>
						repo.toLowerCase() === args.repository.toLowerCase(),
				)
			)
				throw new Error(
					'This repository is not selected for the connection.',
				);
			const path = `/v1/git/${connection.id}/${args.repository}.git`;

			const command =
				'git -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-id: $WERKER_RUN_ID" -c "http.$WERKER_GATEWAY/.extraHeader=x-werker-run-token: $WERKER_RUN_TOKEN" -c http.followRedirects=false';

			return output({
				path,
				clone: `${command} clone "$WERKER_GATEWAY${path}"`,
				fetch: `${command} -C <working-directory> fetch origin`,
				push: `${command} -C <working-directory> push origin HEAD`,
				note: 'Run in the sandbox. Replace <working-directory> with the clone directory. Never print the run token.',
			});
		},
	});

	// Which of them a run gets is the registry's answer for its
	// connections' adapters; Git also needs the sandbox's gateway.
	const given = new Set<string>(
		connections.flatMap((connection) =>
			adapter_tools(connection.adapter),
		),
	);

	return [list, request, list_mcp, call_mcp, git].filter(
		(tool) =>
			given.has(tool.name) &&
			(tool.name !== 'github_git' || git_available) &&
			permits(tool.name),
	);
}
