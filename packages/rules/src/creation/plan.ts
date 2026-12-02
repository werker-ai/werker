import {
	abilities,
	adapters,
	services,
	triggers,
	type AbilityId,
	type GeneratedWorkflow,
	type NeedState,
	type PlanNeed,
	type PlanSchedule,
	type ToolName,
} from '@werkerai/domain';
import {
	adapter_tools,
	ready_abilities,
	type ToolFacts,
} from '../tools.ts';
import { generated_workflow_problems } from '../workflow-steps.ts';

const registry = { ...triggers, ...abilities };

/** Abilities a plan may name as a need: built ones the generator is offered. */
export const offered_abilities = Object.entries(abilities).flatMap(
	([id, ability]) => (ability.status === 'offered' ? [id] : []),
);

/** Whether a need names an ability the generator is offered. */
export function is_offered_ability(id: string): id is AbilityId {
	return offered_abilities.includes(id);
}

/** What a plan may name as unsupported: planned parts, or `other`. */
export const unsupported_parts = [
	...Object.entries(registry).flatMap(([id, entry]) =>
		entry.status === 'planned' ? [id] : [],
	),
	'other',
];

/** The tools that use a connection, by the ability a need names. */
const connection_tool = new Map<string, ToolName>([
	['web_search', 'connection_request'],
	['http_service', 'connection_request'],
	['mcp_service', 'mcp_call_tool'],
	['github_git', 'github_git'],
]);

const host_pattern = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/** What is wrong with a schedule, as sentences; empty when it is fine. */
export function schedule_problems(schedule: PlanSchedule) {
	const problems: string[] = [];

	const whole = (value: number, most: number) =>
		Number.isInteger(value) && value >= 0 && value <= most;

	if (!['hour', 'day', 'week'].includes(schedule.every))
		problems.push('Choose every hour, day or week.');

	if (!whole(schedule.minute, 59))
		problems.push('The minute must be from 0 to 59.');

	if (!whole(schedule.hour, 23))
		problems.push('The hour must be from 0 to 23.');

	if (!whole(schedule.weekday, 6))
		problems.push('Choose a day of the week.');

	try {
		new Intl.DateTimeFormat('en', { timeZone: schedule.time_zone });
	} catch {
		problems.push(`Unknown time zone ${schedule.time_zone}.`);
	}

	return problems;
}

/** A connection as a plan may name it. */
export type PlanConnection = {
	readonly id: string;
	readonly adapter: string;
	/** The registry service it was made from, when it was made from one. */
	readonly service?: string | null | undefined;
};

const known_services = new Map<
	string,
	{
		readonly offers: readonly {
			readonly ability: AbilityId;
			readonly how: string;
		}[];
	}
>(Object.entries(services));

/**
 * What a connection's service lets a step do, by ability, with the
 * request to make; empty for a connection not made from a registry
 * service.
 */
export function service_offers(connection: PlanConnection) {
	return known_services.get(connection.service ?? '')?.offers ?? [];
}

/** Abilities that only a connection whose service offers them gives. */
const service_abilities: readonly string[] = ['web', 'web_search'];

const offers = (connection: PlanConnection, ability: string) =>
	service_offers(connection).some(
		(offer) => offer.ability === ability,
	);

/**
 * Problems with a generated plan, as sentences the generator can act
 * on: the agents' and steps' own problems, a schedule that cannot be
 * saved, a need that names no known ability or leaves out what the
 * ability must be told, and an unsupported part that is not one.
 */
export function plan_problems(
	plan: GeneratedWorkflow,
	connections: readonly PlanConnection[],
): string[] {
	const problems = generated_workflow_problems(plan);

	if (plan.schedule)
		problems.push(...schedule_problems(plan.schedule));

	for (const need of plan.needs ?? []) {
		const label = `Need "${need.ability}"`;

		if (!offered_abilities.includes(need.ability)) {
			problems.push(
				`${label} is not an ability; choose from ${offered_abilities.join(', ')}, or list it under unsupported.`,
			);
			continue;
		}

		// Sites are listed only when the description names them.
		for (const host of need.hosts) {
			if (!host_pattern.test(host))
				problems.push(
					`${label} has "${host}", which is not a host name such as example.com.`,
				);
		}

		// Web pages come through the sandbox unless a connection is named.
		const tool =
			need.ability === 'web' && need.connection
				? 'connection_request'
				: connection_tool.get(need.ability);

		if (!tool) continue;

		if (!need.connection && !need.service?.trim()) {
			problems.push(
				`${label} must name a saved connection by its id in connection, or the service to connect in service.`,
			);
			continue;
		}

		const connection = connections.find(
			(item) => item.id === need.connection,
		);

		if (need.connection && !connection) {
			problems.push(
				`${label} names connection "${need.connection}", which is not saved here; name the service in service instead.`,
			);
		} else if (
			connection &&
			!adapter_tools(connection.adapter).includes(tool)
		) {
			problems.push(
				`${label} names connection "${need.connection}", a ${connection.adapter} connection that does not give ${tool}.`,
			);
		} else if (
			connection &&
			service_abilities.includes(need.ability) &&
			!offers(connection, need.ability)
		) {
			problems.push(
				`${label} names connection "${need.connection}", which is not a service that offers ${need.ability}; name one listed with ${need.ability}, or the service to connect in service.`,
			);
		}
	}

	for (const part of plan.unsupported ?? []) {
		if (!unsupported_parts.includes(part.part))
			problems.push(
				`Unsupported part "${part.part}" is not known; choose from ${unsupported_parts.join(', ')}.`,
			);

		if (!part.what.trim())
			problems.push(
				`Unsupported part "${part.part}" must say in what which part of the request it is.`,
			);
	}

	return problems;
}

/** What decides whether a plan's needs are met. */
export type ReadinessFacts = {
	/** The tools the run was given. */
	readonly tools: readonly ToolName[];
	/** The run's sandbox; null when it has none. */
	readonly sandbox:
		| (NonNullable<ToolFacts['sandbox']> & {
				readonly allowed_hosts: readonly string[];
		  })
		| null;
	readonly connections: readonly PlanConnection[];
};

/** The gateway's rule: a host, or `.example.com` for it and its subdomains. */
function allows(rule: string, host: string) {
	const allowed = rule.toLowerCase();
	const wanted = host.toLowerCase();

	return allowed.startsWith('.')
		? wanted.endsWith(allowed) || wanted === allowed.slice(1)
		: wanted === allowed;
}

function missing_for(
	need: PlanNeed,
	ready: readonly AbilityId[],
	facts: ReadinessFacts,
): NeedState['missing'] {
	// A page read through a connected service needs no sandbox.
	if (need.ability === 'web' && need.connection) {
		return facts.connections.some(
			(connection) =>
				connection.id === need.connection &&
				offers(connection, 'web'),
		)
			? undefined
			: 'connection';
	}

	const sandboxed = ['shell', 'files', 'web', 'provider_api'];

	if (sandboxed.includes(need.ability) && !facts.sandbox)
		return 'sandbox';

	if (
		['web', 'provider_api'].includes(need.ability) &&
		(facts.sandbox?.network ?? 'none') === 'none'
	)
		return 'network';

	if (
		need.ability === 'provider_api' &&
		facts.sandbox?.key_references === false
	)
		return 'keys';

	if (need.ability === 'web') {
		const sandbox = facts.sandbox;

		// An open network reaches every site.
		if (sandbox?.network === 'open') return undefined;

		const refused = need.hosts.filter(
			(host) =>
				!sandbox?.allowed_hosts.some((rule) => allows(rule, host)),
		);

		return refused.length ? 'hosts' : undefined;
	}

	if (need.ability === 'classify')
		return ready.includes('classify') ? undefined : 'classifier';

	if (connection_tool.has(need.ability)) {
		const connected = facts.connections.some(
			(connection) => connection.id === need.connection,
		);

		if (!connected) return 'connection';

		// Git also needs the sandbox and its network.
		if (!ready.includes(need.ability)) {
			if (!facts.sandbox) return 'sandbox';

			return facts.sandbox.network !== 'none' &&
				facts.sandbox.key_references === false
				? 'keys'
				: 'network';
		}
	}

	return undefined;
}

/**
 * Each need of a plan with whether the run's tools, sandbox and
 * connections meet it, and what is missing when they do not. For
 * `web`, `hosts` on a need that is not ready are the sites the
 * sandbox's network does not allow.
 */
export function plan_readiness(
	needs: readonly PlanNeed[],
	facts: ReadinessFacts,
): NeedState[] {
	const ready = ready_abilities(
		facts.tools,
		facts.sandbox,
		facts.connections.map((connection) => connection.service),
	);

	return needs.map((need) => {
		const missing = missing_for(need, ready, facts);

		return missing
			? { ...need, ready: false, missing }
			: { ...need, ready: true };
	});
}

/**
 * The connections a plan could read web pages through instead of the
 * sandbox: those whose service offers `web`, when a `web` need is not
 * ready and names no connection. Empty when no need is in that state.
 */
export function web_readers<Connection extends PlanConnection>(
	needs: readonly NeedState[],
	connections: readonly Connection[],
) {
	const unrouted = needs.some(
		(need) =>
			need.ability === 'web' && !need.ready && !need.connection,
	);

	return unrouted
		? connections.filter((connection) => offers(connection, 'web'))
		: [];
}

/**
 * What a run that waits for setup says it is waiting for: the needs
 * of the work being created that are not ready, by their registry
 * summary.
 */
export function setup_text(needs: readonly NeedState[]) {
	const lacking = needs.flatMap((need) =>
		need.ready
			? []
			: [
					need.service ??
						abilities[need.ability].summary.replace(/\.$/, ''),
				],
	);

	return `Not created yet. It needs something that is not set up: ${lacking.join('; ')}. Set it up, then continue.`;
}

/** Adapters a service ability's connection can have, for the brief. */
export function service_adapters_for(ability: string) {
	const tool = connection_tool.get(ability);

	return tool
		? Object.keys(adapters).filter((adapter) =>
				adapter_tools(adapter).includes(tool),
			)
		: [];
}
