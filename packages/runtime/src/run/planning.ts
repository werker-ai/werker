import type { InstanceSettings } from '@werkerai/db';
import {
	tools as registry_tools,
	service_adapters,
	type PlanNeed,
	type ToolName,
} from '@werkerai/domain';
import {
	adapter_tools,
	plan_readiness,
	run_tools,
} from '@werkerai/rules';
import { sandbox_keys } from '../sandbox/host.ts';
import type { RuntimeConnection } from '../service-tools.ts';
import type { Planning } from '../workflow.ts';

export function is_tool_name(name: string): name is ToolName {
	return name in registry_tools;
}

/** The tools a service connection can give a run, from the registry. */
const service_tool_names = new Set<string>(
	service_adapters.flatMap(adapter_tools),
);

/** What step agents can do, from the run's tools, for the generator. */
export function step_abilities(
	tools: readonly string[],
	sandbox: InstanceSettings | null,
) {
	const lines = [
		'- Reason, and run JavaScript with the codemode tool (QuickJS: no files, no network on its own).',
	];

	if (tools.includes('classify')) {
		lines.push(
			'- Label or score data against questions with tools.classify from a codemode script.',
		);
	}

	const services = tools.filter((name) =>
		service_tool_names.has(name),
	);

	if (services.length)
		lines.push(
			`- Use saved tenant service connections through Code Mode: ${services.map((name) => `tools.${name}`).join(', ')}. Credentials stay in the worker or gateway. Discover connection IDs with connections_list when available; HTTP paths are relative to the saved endpoint. GitHub Git commands use the gateway and require shell. Mutations are not automatically replayed.`,
		);

	if (sandbox) {
		let network = 'no network';

		if (sandbox.sandbox_network === 'open') {
			network = 'open network';
		} else if (sandbox.sandbox_network === 'gateway') {
			if (sandbox.sandbox_allowed_hosts.length)
				network = `network only to: ${sandbox.sandbox_allowed_hosts.join(', ')}`;
			else if (sandbox_keys(sandbox))
				network = 'no network except provider API calls by reference';
		}

		lines.push(
			`- Run shell commands with tools.shell from a codemode script, in the run's own Linux sandbox (image ${sandbox.sandbox_image}; ${network}). Files under /work persist for the whole run and are shared by all steps.`,
		);
	} else {
		lines.push(
			'- No shell or local files. External access is only through the service tools listed above, if any.',
		);
	}

	return lines.join('\n');
}

/**
 * What the generator plans against in this run. `given` is the
 * capability and service tools the run has; `sandbox` is the
 * instance's settings when the run has a sandbox, else null.
 */
export function run_planning(
	time_zone: string | null,
	services: readonly RuntimeConnection[],
	given: readonly string[],
	sandbox: InstanceSettings | null,
): Planning {
	// The tenant's service connections as a plan names them, each
	// with the registry service it was made from.
	const connections = services.map((connection) => ({
		id: connection.id,
		adapter: connection.adapter,
		name: connection.name,
		base_url: connection.base_url,
		service: connection.config.service,
	}));

	// Each need of a plan with whether this run's setup meets it.
	const readiness = (needs: readonly PlanNeed[]) =>
		plan_readiness(needs, {
			// Every step also has Code Mode and finish_step, and the
			// shell when the run has a sandbox.
			tools: [
				...run_tools({
					bound: [],
					adapters: [],
					sandbox: null,
				}),
				...given.filter(is_tool_name),
				...(sandbox ? (['shell'] as const) : []),
			],
			sandbox: sandbox
				? {
						network: sandbox.sandbox_network,
						key_references: sandbox_keys(sandbox),
						allowed_hosts: sandbox.sandbox_allowed_hosts,
					}
				: null,
			connections,
		});

	return { time_zone, connections, readiness };
}
