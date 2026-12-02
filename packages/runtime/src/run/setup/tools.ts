import { CodemodeSandbox } from '@earendil-works/pi-codemode';
import { createRegistry } from '@earendil-works/pi-durable';
import { createCodemodeExtension } from '@earendil-works/pi-durable/codemode';
import {
	bind_capabilities,
	classify_implementations,
	open_secret,
	secret_context,
} from '@werkerai/connections';
import { generation_tools } from '@werkerai/rules';
import { capability_extension } from '../../tools/capabilities.ts';
import type { RunSandbox } from '../../sandbox/open.ts';
import { service_tools } from '../../tools/service-tools.ts';
import { audit, service_called, shell_ran } from '../audit.ts';
import type { RunConnections } from './connections.ts';
import { is_tool_name } from './planning.ts';
import type { RunScope } from '../scope.ts';

/** The run's bound capabilities as tools, each using its workspace's key. */
function capability_tools(
	scope: RunScope,
	{ bindings, tool_bindings }: RunConnections,
) {
	return bind_capabilities({
		bindings: tool_bindings,
		connections: bindings.map((binding) => {
			const connection = {
				id: binding.connection_id,
				adapter: binding.adapter,
			};

			const with_url = binding.base_url
				? { ...connection, base_url: binding.base_url }
				: connection;

			return binding.secret_id
				? { ...with_url, secret_ref: binding.secret_id }
				: with_url;
		}),
		implementations: classify_implementations,
		resolve_secret: async (secret_id) => {
			const sealed = bindings.find(
				(binding) => binding.secret_id === secret_id,
			)?.sealed;

			return sealed
				? open_secret(
						scope.master_key,
						sealed,
						secret_context(scope.workspace_id, secret_id),
					)
				: undefined;
		},
	});
}

/**
 * The tools this run is given: Code Mode, and through its scripts the
 * bound capabilities, the service tools and, with a sandbox, the
 * shell. Service calls and shell commands go to the audit log.
 */
export async function bind_tools(
	scope: RunScope,
	connections: RunConnections,
	{ sandbox, git }: RunSandbox,
) {
	const bound = await capability_tools(scope, connections);

	const service_bound = service_tools(
		connections.services,
		connections.permits,
		sandbox ? git : null,
		connections.load_services,
		(call) => audit(scope, service_called(call, scope.run_id)),
	);

	const capabilities = capability_extension(
		bound,
		sandbox,
		service_bound,
		(ran) =>
			audit(
				scope,
				shell_ran(ran, scope.run_id, sandbox?.name ?? null),
			),
	);

	// The capability and service tools this run was actually given.
	const given = [...bound, ...service_bound].map((tool) => tool.name);
	const registry = createRegistry();

	const codemode = createCodemodeExtension({
		sandbox: new CodemodeSandbox({
			memoryLimitBytes: 256 * 1024 * 1024,
		}),
		// Scripts reach models only through bound capabilities, so
		// they never name a provider.
		models: false,
	});

	registry.install(codemode);
	registry.install(capabilities);

	// What the generator may use to look at what is connected: Code
	// Mode and the read-only service tools, when the run has any.
	const generator_tools = generation_tools(
		given.filter(is_tool_name),
	);

	const inspection = [
		...(codemode.tools ?? []),
		...(capabilities.tools ?? []),
	].filter(
		(tool) =>
			tool.name !== 'define_workflow' &&
			generator_tools.some((name) => name === tool.name),
	);

	// Whose model a capability's spend is counted on (`usage_rows`).
	// classify_rows spends on classify@1's model.
	const tool_models = Object.fromEntries(
		bound.flatMap((tool) =>
			tool.name === 'classify'
				? [
						[tool.name, tool.model],
						['classify_rows', tool.model],
					]
				: [[tool.name, tool.model]],
		),
	);

	return {
		registry,
		codemode,
		capabilities,
		given,
		inspection,
		tool_models,
	};
}

export type RunTools = Awaited<ReturnType<typeof bind_tools>>;
