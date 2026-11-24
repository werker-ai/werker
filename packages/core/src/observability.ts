import {
	list_run_spans,
	load_run_workflow,
	read_daily_stats,
	read_failures,
	read_prices,
	read_run_interventions,
	read_run_meters,
	read_run_stats,
	read_run_usage_total,
	read_spend,
	read_stats_totals,
	read_tool_stats,
	write_prices,
	type Db,
	type RunSpend,
} from '@werkerai/db';
import {
	observability_ranges,
	type CostRollup,
	type CostRollups,
	type ObservabilityOverview,
	type ObservabilityRange,
	type PriceList,
	type RunSpan,
	type RunTrace,
	type SandboxUsage,
	type ServiceCalls,
} from '@werkerai/domain';
import {
	build_timeline,
	cost_parts,
	intervention_count,
	interventions_per_run,
	model_totals,
	service_cost,
	step_totals,
	tool_rows,
	trace_metrics,
	turn_rows,
} from '@werkerai/rules';
import { is_id } from './ids.ts';

/** When a range starts, from now. */
export function range_start(range: ObservabilityRange) {
	const days =
		observability_ranges.find((option) => option.key === range)
			?.days ?? 7;

	return new Date(Date.now() - days * 86_400_000);
}

function known_time_zone(time_zone: string) {
	try {
		return new Intl.DateTimeFormat('en', {
			timeZone: time_zone,
		}).resolvedOptions().timeZone;
	} catch {
		return 'UTC';
	}
}

/**
 * A run's trace and what it cost: its spans as a nested trace, turns
 * and tool calls, per step and per model, and the three parts of its
 * cost at the instance's prices. Null for an ID that is not a run.
 */
export async function get_run_trace(
	db: Db,
	tenant_id: string,
	run_id: string,
): Promise<RunTrace | null> {
	if (!is_id(run_id)) return null;

	const [spans, workflow, meters, usage, prices] = await Promise.all([
		list_run_spans(db, tenant_id, run_id),
		load_run_workflow(db, tenant_id, run_id),
		read_run_meters(db, tenant_id, run_id),
		read_run_usage_total(db, tenant_id, run_id),
		read_prices(db),
	]);

	// A run in the trace is a conversation: named by its step.
	const name = (first: RunSpan) => {
		if (first.conversation_kind === 'generation')
			return 'Creating the work';

		if (first.step_position === null) return 'Run';

		const step = workflow?.steps[first.step_position];

		const resumed = first.step_resume
			? ` (resumed ${first.step_resume})`
			: '';

		return `${first.step_position + 1}. ${step?.name ?? 'Step'}${resumed}`;
	};

	const timeline = build_timeline(spans, name);

	const model_cost = spans.reduce(
		(sum, span) => sum + span.cost_usd,
		0,
	);

	return {
		timeline,
		turns: turn_rows(spans),
		tools: tool_rows(spans),
		metrics: trace_metrics(spans, timeline),
		prompt:
			spans.find((span) => span.kind === 'turn' && span.input_summary)
				?.input_summary ?? null,
		steps: step_totals(spans),
		models: model_totals(spans),
		usage_cost: usage.cost,
		usage_tokens: usage.tokens,
		// Model cost from run_usage when the worker recorded it: it is the
		// run's authoritative total. Spans give it before then.
		cost: cost_parts(
			usage.tokens > 0 ? usage.cost : model_cost,
			meters.sandboxes,
			meters.services,
			prices,
		),
		services: meters.services.map((calls) => ({
			service: calls.service,
			calls: calls.calls,
			cost: service_cost(calls, prices),
		})),
	};
}

/**
 * The tenant's work over a range, as my-pi's overview: totals with
 * model latency, per day in `time_zone`, per tool and per run.
 */
export async function get_observability_overview(
	db: Db,
	tenant_id: string,
	range: ObservabilityRange,
	time_zone: string,
	run_limit = 100,
): Promise<ObservabilityOverview> {
	const since = range_start(range);

	const [totals, daily, tools, runs] = await Promise.all([
		read_stats_totals(db, tenant_id, since),
		read_daily_stats(
			db,
			tenant_id,
			since,
			known_time_zone(time_zone),
		),
		read_tool_stats(db, tenant_id, since),
		read_run_stats(db, tenant_id, since, run_limit),
	]);

	return { since: since.toISOString(), totals, daily, tools, runs };
}

/** Failed tool and model calls over a range, newest first. */
export function get_failures(
	db: Db,
	tenant_id: string,
	range: ObservabilityRange,
	limit = 30,
) {
	return read_failures(db, tenant_id, range_start(range), limit);
}

type Group = {
	id: string;
	name: string;
	runs: Set<string>;
	turns: number;
	model_cost: number;
	/** Runs whose sandbox time and service calls belong to it. */
	metered: Set<string>;
};

type Spend = Awaited<ReturnType<typeof read_spend>>;

/** Counts one row of spend for the group with this ID, if it has one. */
function add_spend(
	map: Map<string, Group>,
	id: string | null,
	name: string | null,
	row: RunSpend,
	metered: boolean,
) {
	if (!id) return;

	const group = map.get(id) ?? {
		id,
		name: name ?? id.slice(0, 8),
		runs: new Set<string>(),
		turns: 0,
		model_cost: 0,
		metered: new Set<string>(),
	};

	group.runs.add(row.run_id);
	group.turns += row.turns;
	group.model_cost += row.model_cost;

	if (metered) group.metered.add(row.run_id);
	map.set(id, group);
}

/** Spend grouped by the agent, workflow and factory of each row. */
function grouped_spend(runs: readonly RunSpend[]) {
	const groups = {
		agents: new Map<string, Group>(),
		workflows: new Map<string, Group>(),
		factories: new Map<string, Group>(),
	};

	for (const row of runs) {
		add_spend(
			groups.agents,
			row.agent_id,
			row.agent_name,
			row,
			row.run_agent_id !== null && row.run_agent_id === row.agent_id,
		);
		add_spend(
			groups.workflows,
			row.workflow_id,
			row.workflow_name,
			row,
			true,
		);
		add_spend(
			groups.factories,
			row.factory_id,
			row.factory_name,
			row,
			true,
		);
	}

	return groups;
}

const of_runs = <T extends { run_id: string }>(
	rows: readonly T[],
	runs: Set<string>,
) => rows.filter((row) => runs.has(row.run_id));

/** Each group's cost, the most costly first, then the most turns. */
function sorted_rollups(
	map: Map<string, Group>,
	spend: Spend,
	prices: PriceList,
) {
	// Per run, like sandbox time: for an agent, only its own runs.
	const stepped_in = (group: Group) =>
		of_runs(spend.interventions, group.metered).reduce(
			(sum, row) => sum + intervention_count(row),
			0,
		);

	const rollup = (group: Group): CostRollup => ({
		id: group.id,
		name: group.name,
		runs: group.runs.size,
		turns: group.turns,
		...cost_parts(
			group.model_cost,
			of_runs<SandboxUsage>(spend.sandboxes, group.metered),
			of_runs<ServiceCalls>(spend.services, group.metered),
			prices,
		),
		interventions: stepped_in(group),
		interventions_per_run: interventions_per_run(
			stepped_in(group),
			group.metered.size,
		),
	});

	return [...map.values()]
		.map(rollup)
		.sort((a, b) => b.total - a.total || b.turns - a.turns);
}

/**
 * Cost per agent, per workflow and per factory over a range. Model
 * spend is split by the agent each step ran as. Sandbox time, service
 * calls and the times a person stepped in are per run: they count for
 * the run's workflow and factory, and for an agent only when the run
 * had that one agent.
 */
export async function get_cost_rollups(
	db: Db,
	tenant_id: string,
	range: ObservabilityRange,
): Promise<CostRollups> {
	const since = range_start(range);

	const [spend, prices] = await Promise.all([
		read_spend(db, tenant_id, since),
		read_prices(db),
	]);

	const groups = grouped_spend(spend.runs);

	return {
		agents: sorted_rollups(groups.agents, spend, prices),
		workflows: sorted_rollups(groups.workflows, spend, prices),
		factories: sorted_rollups(groups.factories, spend, prices),
		total: cost_parts(
			spend.runs.reduce((sum, row) => sum + row.model_cost, 0),
			spend.sandboxes,
			spend.services,
			prices,
		),
	};
}

/**
 * Times a person stepped in on a run: questions answered, stops, and
 * runs of it again after it failed. Null for an ID that is not a run's.
 */
export function get_run_interventions(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return Promise.resolve(null);

	return read_run_interventions(db, tenant_id, run_id);
}

/** The instance's price list. */
export function get_prices(db: Db) {
	return read_prices(db);
}

/**
 * Replaces the instance's price list. The caller has checked that the
 * user is an instance admin. Throws a TypeError for a bad price.
 */
export async function set_prices(db: Db, prices: PriceList) {
	const values = [
		...prices.sandboxes.flatMap((price) => [
			price.cpu_second,
			price.gib_second,
		]),
		...prices.services.map((price) => price.per_call),
	];

	if (values.some((value) => value !== null && !(value >= 0)))
		throw new TypeError('A price must be a number of 0 or more.');

	const services = prices.services.map((price) =>
		price.service.trim(),
	);

	if (services.some((service) => !service))
		throw new TypeError('A service price needs the service’s id.');

	if (new Set(services).size !== services.length)
		throw new TypeError('Each service has one price.');

	await write_prices(db, {
		sandboxes: prices.sandboxes,
		services: prices.services.map((price) => ({
			service: price.service.trim(),
			per_call: price.per_call,
		})),
	});
}
