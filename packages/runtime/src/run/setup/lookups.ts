import {
	mcp_call_tool,
	mcp_list_tools,
	service_request,
} from '@werkerai/connections';
import {
	lookup_request_problem,
	lookup_sources,
} from '@werkerai/rules';
import {
	reported,
	status_of,
	type RuntimeConnection,
} from '../../tools/service-tools.ts';
import type { Lookups } from '../../workflow/types.ts';
import { audit, service_called } from '../audit.ts';
import type { RunConnections } from './connections.ts';
import type { RunScope } from '../scope.ts';

/** A connection as the lookup rules read it. */
const as_planned = (connection: RuntimeConnection) => ({
	id: connection.id,
	adapter: connection.adapter,
	name: connection.name,
	service: connection.config.service,
});

/**
 * What this run's creation may look up while it shapes the work,
 * through the workspace's connected services. Undefined when none of
 * them searches, reads pages or answers over MCP. Each call uses the
 * connection as it is now and is recorded in the audit log, like a
 * step's service call.
 */
export function run_lookups(
	scope: RunScope,
	connections: Pick<
		RunConnections,
		'services' | 'load_services' | 'permits'
	>,
): Lookups | undefined {
	const sources = lookup_sources(
		connections.services.map(as_planned),
	).filter((source) =>
		connections.permits(
			source.adapter === 'mcp'
				? 'mcp_call_tool'
				: 'connection_request',
		),
	);

	if (!sources.length) return undefined;

	const find = async (id: string) => {
		const connection = sources.some((source) => source.id === id)
			? (await connections.load_services()).find(
					(item) => item.id === id,
				)
			: undefined;

		if (!connection)
			throw new Error(
				'This connection is not available to this run.',
			);

		return connection;
	};

	const on_call: Parameters<typeof reported>[0] = (call) =>
		audit(scope, service_called(call, scope.run_id));

	return {
		sources,
		request_problem: (id, method, path) => {
			const connection = connections.services.find(
				(item) => item.id === id,
			);

			return connection
				? lookup_request_problem(as_planned(connection), method, path)
				: 'This connection is not available to this run.';
		},
		request: async (id, request, signal) => {
			const connection = await find(id);

			return reported(
				on_call,
				{
					tool: 'connection_request',
					connection,
					what: `${request.method.toUpperCase()} ${request.path.split('?')[0] ?? ''}`,
				},
				() => service_request(connection, request, signal),
				status_of,
			);
		},
		mcp_tools: async (id, signal) =>
			mcp_list_tools(await find(id), signal),
		mcp_call: async (id, tool, args, signal) => {
			const connection = await find(id);

			return reported(
				on_call,
				{ tool: 'mcp_call_tool', connection, what: tool },
				() => mcp_call_tool(connection, tool, args, signal),
			);
		},
	};
}
