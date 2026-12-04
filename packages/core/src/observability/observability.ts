import {
	list_run_spans,
	load_run_workflow,
	read_daily_stats,
	read_failures,
	read_failures_page,
	read_prices,
	read_run_interventions,
	read_run_meters,
	read_run_span,
	read_run_stats,
	read_run_stats_page,
	read_run_usage_total,
	read_stats_totals,
	read_tool_stats,
	write_prices,
	type Db,
} from '@werkerai/db';
import {
	observability_ranges,
	type FailureRow,
	type ListPage,
	type ListQuery,
	type ObservabilityOverview,
	type ObservabilityRange,
	type PriceList,
	type RunSpan,
	type RunStats,
	type RunTrace,
	type SpanText,
} from '@werkerai/domain';
import {
	build_timeline,
	cost_parts,
	model_totals,
	service_cost,
	span_text,
	step_totals,
	tool_rows,
	trace_metrics,
	trace_span_key,
	turn_rows,
} from '@werkerai/rules';
import { is_id } from '../ids.ts';
import { known_time_zone } from '../runs/reads.ts';

/** When a range starts, from now. */
export function range_start(range: ObservabilityRange) {
	const days =
		observability_ranges.find((option) => option.key === range)
			?.days ?? 7;

	return new Date(Date.now() - days * 86_400_000);
}

/**
 * A run's trace and what it cost: its spans as a nested trace, turns
 * and tool calls, per step and per model, and the three parts of its
 * cost at the instance's prices. Null for an ID that is not a run.
 */
export async function get_run_trace(
	db: Db,
	workspace_id: string,
	run_id: string,
): Promise<RunTrace | null> {
	if (!is_id(run_id)) return null;

	const [spans, workflow, meters, usage, prices] = await Promise.all([
		list_run_spans(db, workspace_id, run_id),
		load_run_workflow(db, workspace_id, run_id),
		read_run_meters(db, workspace_id, run_id),
		read_run_usage_total(db, workspace_id, run_id),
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
 * What one span of a run's trace said, by its trace span ID: read when
 * its details open, not with the trace. Null for a span with no text
 * of its own or that is not the run's.
 */
export async function get_span_text(
	db: Db,
	workspace_id: string,
	run_id: string,
	span_id: string,
): Promise<SpanText | null> {
	const key = trace_span_key(span_id);

	if (!is_id(run_id) || !key) return null;

	const span = await read_run_span(db, workspace_id, run_id, key);

	return span && span.kind === key.kind ? span_text(span) : null;
}

/**
 * The workspace's work over a range, as my-pi's overview: totals with
 * model latency, per day in `time_zone`, the newest failures and the
 * runs most recently active.
 */
export async function get_observability_overview(
	db: Db,
	workspace_id: string,
	range: ObservabilityRange,
	time_zone: string,
	{ run_limit = 8, failure_limit = 5 } = {},
): Promise<ObservabilityOverview> {
	const since = range_start(range);

	const [totals, daily, failures, runs] = await Promise.all([
		read_stats_totals(db, workspace_id, since),
		read_daily_stats(
			db,
			workspace_id,
			since,
			known_time_zone(time_zone),
		),
		read_failures(db, workspace_id, since, failure_limit),
		read_run_stats(db, workspace_id, since, run_limit),
	]);

	return {
		since: since.toISOString(),
		totals,
		daily,
		failures,
		runs,
	};
}

/**
 * A page of the runs active over a range, searched, filtered and
 * sorted in the database, with what every run in the range cost.
 */
export async function get_runs_page(
	db: Db,
	workspace_id: string,
	range: ObservabilityRange,
	query: ListQuery,
): Promise<ListPage<RunStats> & { readonly cost_usd: number }> {
	const since = range_start(range);

	const [page, totals] = await Promise.all([
		read_run_stats_page(db, workspace_id, since, query),
		read_stats_totals(db, workspace_id, since),
	]);

	return { ...page, cost_usd: totals.cost_usd };
}

/** Per tool over a range, most total time first. */
export function get_tool_stats(
	db: Db,
	workspace_id: string,
	range: ObservabilityRange,
) {
	return read_tool_stats(db, workspace_id, range_start(range));
}

/**
 * A page of the failed tool and model calls over a range, searched,
 * filtered and sorted in the database.
 */
export function get_failures_page(
	db: Db,
	workspace_id: string,
	range: ObservabilityRange,
	query: ListQuery,
): Promise<ListPage<FailureRow>> {
	return read_failures_page(
		db,
		workspace_id,
		range_start(range),
		query,
	);
}

/**
 * Times a person stepped in on a run: questions answered, stops, and
 * runs of it again after it failed. Null for an ID that is not a run's.
 */
export function get_run_interventions(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return Promise.resolve(null);

	return read_run_interventions(db, workspace_id, run_id);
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
