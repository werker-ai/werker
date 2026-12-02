import type { InstanceSettings } from '@werkerai/db';
import {
	tools as registry_tools,
	type ProjectFile,
	service_adapters,
	type PlanNeed,
	type ToolName,
} from '@werkerai/domain';
import {
	adapter_tools,
	images_brief,
	plan_readiness,
	run_tools,
	type OfferedImage,
} from '@werkerai/rules';
import { project_plan_note } from '../../project/project.ts';
import {
	sandbox_keys,
	sandbox_provider_git,
} from '../../sandbox/host.ts';
import type { RuntimeConnection } from '../../tools/service-tools.ts';
import type { Planning } from '../../workflow.ts';

export function is_tool_name(name: string): name is ToolName {
	return name in registry_tools;
}

/** The tools a service connection can give a run, from the registry. */
const service_tool_names = new Set<string>(
	service_adapters.flatMap(adapter_tools),
);

/**
 * What step agents can do, from the run's tools, for the generator.
 * `images` is the images its sandbox can start from, each with what
 * a probe found installed; `project` the files its project holds now.
 */
export function step_abilities(
	tools: readonly string[],
	sandbox: InstanceSettings | null,
	images: readonly OfferedImage[] = [],
	project: readonly ProjectFile[] = [],
) {
	const lines = [
		'- Reason, and run JavaScript with the codemode tool (QuickJS: no files, no network on its own).',
	];

	if (tools.includes('classify')) {
		lines.push(
			'- Label or score data against questions with tools.classify from a codemode script. Ask one judgment per question, one a person could make at a glance; put in `state` only the fields that question needs; and make the decision in the script from the answers. A bool answer above 0.7 is yes, below 0.3 no, and in between unsettled. For one judgment over many rows (a CSV or JSON file in /work, read with tools.shell), pass the rows to tools.classify_rows rather than reading them one by one, ask for the ranking you need with order and limit, and use its order rather than re-ranking by hand.',
		);
	}

	const services = tools.filter((name) =>
		service_tool_names.has(name),
	);

	if (services.length)
		lines.push(
			`- Use saved workspace service connections through Code Mode: ${services.map((name) => `tools.${name}`).join(', ')}. Credentials stay in the worker or gateway. Discover connection IDs with connections_list when available; HTTP paths are relative to the saved endpoint. GitHub Git commands use the gateway and require shell. Mutations are not automatically replayed.`,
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
			`- Run shell commands with tools.shell from a codemode script, in the run's own Linux sandbox (${network}).`,
			`  ${project_plan_note}`,
			project_listing(project),
		);

		// Without a list the image is still named, as it always was.
		lines.push(
			images_brief(images) ||
				`  The sandbox starts from the image ${sandbox.sandbox_image}.`,
		);
	} else {
		lines.push(
			'- No shell or local files. External access is only through the service tools listed above, if any.',
		);
	}

	return lines.join('\n');
}

/** Most project files the generator is shown by path. */
const listed_files = 100;

/** The project's files as the generator is shown them. */
export function project_listing(files: readonly ProjectFile[]) {
	if (!files.length)
		return '  The project is empty: this is the first run that saves to it.';

	const shown = files
		.slice(0, listed_files)
		.map((file) => `  - ${file.path} (${file.size} bytes)`);

	const more = files.length - shown.length;

	return [
		'  The project holds now:',
		...shown,
		...(more > 0 ? [`  and ${more} more`] : []),
	].join('\n');
}

/**
 * What the generator plans against in this run. `given` is the
 * capability and service tools the run has; `sandbox` is the
 * instance's settings when the run has a sandbox, else null, and
 * `images` the images that sandbox can start from.
 */
export function run_planning(
	time_zone: string | null,
	services: readonly RuntimeConnection[],
	given: readonly string[],
	sandbox: InstanceSettings | null,
	images: readonly OfferedImage[] = [],
): Planning {
	// The workspace's service connections as a plan names them, each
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
						provider_git: sandbox_provider_git(sandbox),
						allowed_hosts: sandbox.sandbox_allowed_hosts,
					}
				: null,
			connections,
		});

	return {
		time_zone,
		connections,
		readiness,
		images: sandbox ? images : [],
	};
}
