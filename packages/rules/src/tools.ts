import {
	abilities,
	adapters,
	capabilities,
	services,
	tools,
	type AbilityId,
	type SandboxNetwork,
	type ToolName,
} from '@werkerai/domain';

/** What decides the tools a run in a workspace is given. */
export type ToolFacts = {
	/** Names of the capabilities bound for the workspace. */
	readonly bound: readonly string[];
	/** Adapters of the workspace's connections. */
	readonly adapters: readonly string[];
	/** The instance's sandbox; null when it has no sandbox host. */
	readonly sandbox: {
		readonly network: SandboxNetwork;
		/**
		 * False when the sandbox adapter has no gateway to hold keys
		 * (Daytona): no provider calls or Git from the sandbox.
		 */
		readonly key_references?: boolean;
		/**
		 * True when the provider's own proxy adds the run's GitHub App
		 * token to the sandbox's requests to GitHub (Docker Cloud
		 * Sandboxes): Git with no gateway.
		 */
		readonly provider_git?: boolean;
	} | null;
};

const known_adapters = new Map(Object.entries(adapters));
const versions = new Map(Object.entries(capabilities));
const tool_names = Object.keys(tools).filter(is_tool_name);

function is_tool_name(name: string): name is ToolName {
	return name in tools;
}

/** The tools a connection with this adapter gives a run. */
export function adapter_tools(adapter: string): readonly ToolName[] {
	const entry = known_adapters.get(adapter);

	return entry?.kind === 'service' ? entry.tools : [];
}

const service_tool_names = new Set<ToolName>(
	Object.keys(adapters).flatMap(adapter_tools),
);

/** A tool as `name@version`, the form capabilities are shown in. */
export function tool_label(name: ToolName) {
	return `${name}@${versions.get(name)?.version ?? '1'}`;
}

/**
 * The tools a workspace's setup adds to a run outside a factory, in the
 * registry's order: a bound classifier, the sandbox's shell, and the
 * tools of each connected service. Git needs a GitHub connection and
 * a sandbox with the gateway, or with a network whose provider adds
 * the GitHub token itself.
 */
export function configured_tools(facts: ToolFacts): ToolName[] {
	const from_services = new Set(
		facts.adapters.flatMap(adapter_tools),
	);

	const gateway =
		facts.sandbox?.network === 'gateway' &&
		facts.sandbox.key_references !== false;

	const provider_git =
		facts.sandbox?.provider_git === true &&
		facts.sandbox.network !== 'none';

	const given = (name: ToolName): boolean => {
		const entry = tools[name];

		if ('with' in entry) return given(entry.with);

		if (name === 'shell') return facts.sandbox !== null;

		if (name === 'github_git')
			return (gateway || provider_git) && from_services.has(name);

		if (versions.has(name)) return facts.bound.includes(name);

		return from_services.has(name);
	};

	return tool_names.filter(given);
}

/** Every tool a step of a run outside a factory is given. */
export function run_tools(facts: ToolFacts): ToolName[] {
	const configured = new Set(configured_tools(facts));

	return tool_names.filter(
		(name) =>
			configured.has(name) ||
			(!('only' in tools[name]) &&
				!('with' in tools[name]) &&
				!versions.has(name) &&
				!service_tool_names.has(name)),
	);
}

/**
 * The tools the generation conversation has, given the tools the run
 * was given: define_workflow to save the work and request_details to
 * ask for what only the person can give. With a tool the registry
 * lets the generator read with, it also gets Code Mode and those
 * tools, to look at what is connected. Which of its own tools a
 * conversation has also depends on where shaping stands
 * (`shaping_tools`).
 */
export function generation_tools(
	given: readonly ToolName[],
): ToolName[] {
	const reads = tool_names.filter(
		(name) =>
			'generator_reads' in tools[name] && given.includes(name),
	);

	const own: ToolName[] = ['define_workflow', 'request_details'];

	return reads.length ? ['codemode', ...reads, ...own] : own;
}

/** Whether each ability is ready, given the tools a run has. */
const ready = {
	code: (has) => has('codemode'),
	ask_user: (has) => has('finish_step'),
	classify: (has) => has('classify'),
	shell: (has) => has('shell'),
	files: (has) => has('shell') && has('finish_step'),
	web: (has, gateway, offered) =>
		(has('shell') && gateway) ||
		(has('connection_request') && offered('web')),
	provider_api: (has, gateway, _offered, keys) =>
		has('shell') && gateway && keys,
	http_service: (has) => has('connection_request'),
	mcp_service: (has) => has('mcp_call_tool'),
	github_git: (has) => has('github_git'),
	team: (has) => has('ask_members'),
	standing_input: () => false,
	memory: () => false,
	file_input: () => false,
	delivery: () => false,
	web_search: (has, _gateway, offered) =>
		has('connection_request') && offered('web_search'),
} satisfies Record<
	AbilityId,
	(
		has: (name: ToolName) => boolean,
		gateway: boolean,
		offered: (ability: AbilityId) => boolean,
		keys: boolean,
	) => boolean
>;

const ability_ids = Object.keys(abilities).filter(
	(id): id is AbilityId => id in abilities,
);

const known_services = new Map<
	string,
	{ readonly offers: readonly { readonly ability: AbilityId }[] }
>(Object.entries(services));

/**
 * The abilities a run has, from the tools it was given, its sandbox
 * and the registry services its connections were made from. `web`
 * means the sandbox has a network (which hosts it reaches is the
 * instance's allowed hosts) or a connected service fetches pages.
 */
export function ready_abilities(
	given: readonly ToolName[],
	sandbox: ToolFacts['sandbox'],
	connected: readonly (string | null | undefined)[] = [],
): AbilityId[] {
	const has = (name: ToolName) => given.includes(name);

	// A network of either kind: the gateway's sites, or every site.
	const gateway =
		sandbox?.network === 'gateway' || sandbox?.network === 'open';

	const offered = (ability: AbilityId) =>
		connected.some((service) =>
			known_services
				.get(service ?? '')
				?.offers.some((offer) => offer.ability === ability),
		);

	const keys = sandbox?.key_references !== false;

	return ability_ids.filter((id) =>
		ready[id](has, gateway, offered, keys),
	);
}

/**
 * The generator's own tools for one planning conversation, by where
 * shaping stands. While the work is shaped with the person: questions
 * (while a round is left) and the brief, and nothing that saves.
 * Once it starts: the tools that save, and questions only while a
 * round is left. `factories`: the run can make a team. `lookups`: a
 * connected service can look something up.
 */
export function shaping_tools(
	mode: 'shape' | 'start',
	facts: { asks: boolean; factories: boolean; lookups: boolean },
): ToolName[] {
	const ask: ToolName[] = facts.asks ? ['request_details'] : [];
	const look: ToolName[] = facts.lookups ? ['look_up'] : [];

	if (mode === 'shape') return [...look, ...ask, 'propose_brief'];

	const team: ToolName[] = facts.factories ? ['define_factory'] : [];

	return [...look, 'define_workflow', ...team, ...ask];
}
