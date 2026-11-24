import {
	sandbox_adapter_names,
	type DailyStats,
	type FailureRow,
	type PriceList,
	type RunSpan,
	type RunStats,
	type SandboxAdapterName,
	type SandboxUsage,
	type ServiceCalls,
	type StatsTotals,
	type ToolStats,
} from '@werkerai/domain';
import type { Db, Queryable } from './client.ts';

/** Channel notified with a run ID each time its spans are saved. */
export const run_spans_channel = 'run_spans';

/** Rows per insert, to keep one statement's parameters small. */
const batch = 500;

/**
 * Saves a run's spans. Keyed on the run, the conversation and the
 * span, so writing the same spans again (after a resume or a restart)
 * replaces them instead of adding to them. Tells whoever watches the
 * run's trace, once the rows are committed.
 */
export function save_run_spans(
	db: Db,
	tenant_id: string,
	run_id: string,
	spans: readonly RunSpan[],
) {
	if (!spans.length) return Promise.resolve();

	return db.with_tenant(tenant_id, async (client) => {
		for (let start = 0; start < spans.length; start += batch) {
			await client.query(
				`INSERT INTO run_spans (
				   tenant_id, run_id, conversation_id, span_key,
				   conversation_kind, step_resume, step_position, seq,
				   turn_index, kind, started_at, duration_ms, model,
				   response_model, input_tokens, output_tokens,
				   cache_read_tokens, cache_write_tokens, cost_usd,
				   stop_reason, tool_name, tool_call_id,
				   parent_tool_call_id, turn_key, is_error, error_text,
				   exit_code, input_summary, output_summary)
				 SELECT $1, $2, s.conversation_id, s.span_key,
				   s.conversation_kind, s.step_resume, s.step_position, s.seq,
				   s.turn_index, s.kind, s.started_at, s.duration_ms, s.model,
				   s.response_model, s.input_tokens, s.output_tokens,
				   s.cache_read_tokens, s.cache_write_tokens, s.cost_usd,
				   s.stop_reason, s.tool_name, s.tool_call_id,
				   s.parent_tool_call_id, s.turn_key, s.is_error, s.error_text,
				   s.exit_code, s.input_summary, s.output_summary
				 FROM jsonb_to_recordset($3::jsonb) AS s (
				   conversation_id text, span_key text, conversation_kind text,
				   step_resume integer, step_position integer, seq integer,
				   turn_index integer, kind text, started_at timestamptz,
				   duration_ms integer, model text, response_model text,
				   input_tokens bigint, output_tokens bigint,
				   cache_read_tokens bigint, cache_write_tokens bigint,
				   cost_usd numeric, stop_reason text, tool_name text,
				   tool_call_id text, parent_tool_call_id text, turn_key text,
				   is_error boolean, error_text text, exit_code integer,
				   input_summary text, output_summary text)
				 ON CONFLICT (run_id, conversation_id, span_key) DO UPDATE SET
				   -- A conversation written at a step's end keeps its step
				   -- when the run's end writes it again without one.
				   conversation_kind = CASE
				     WHEN EXCLUDED.conversation_kind = 'other'
				     THEN run_spans.conversation_kind
				     ELSE EXCLUDED.conversation_kind END,
				   step_resume = coalesce(EXCLUDED.step_resume, run_spans.step_resume),
				   step_position = coalesce(EXCLUDED.step_position, run_spans.step_position),
				   seq = EXCLUDED.seq, turn_index = EXCLUDED.turn_index,
				   started_at = EXCLUDED.started_at,
				   duration_ms = EXCLUDED.duration_ms, model = EXCLUDED.model,
				   response_model = EXCLUDED.response_model,
				   input_tokens = EXCLUDED.input_tokens,
				   output_tokens = EXCLUDED.output_tokens,
				   cache_read_tokens = EXCLUDED.cache_read_tokens,
				   cache_write_tokens = EXCLUDED.cache_write_tokens,
				   cost_usd = EXCLUDED.cost_usd,
				   stop_reason = EXCLUDED.stop_reason,
				   tool_name = EXCLUDED.tool_name,
				   tool_call_id = EXCLUDED.tool_call_id,
				   parent_tool_call_id = EXCLUDED.parent_tool_call_id,
				   turn_key = EXCLUDED.turn_key, is_error = EXCLUDED.is_error,
				   error_text = EXCLUDED.error_text,
				   exit_code = EXCLUDED.exit_code,
				   input_summary = EXCLUDED.input_summary,
				   output_summary = EXCLUDED.output_summary,
				   updated_at = now()`,
				[
					tenant_id,
					run_id,
					JSON.stringify(spans.slice(start, start + batch)),
				],
			);
		}

		await client.query('SELECT pg_notify($1, $2)', [
			run_spans_channel,
			run_id,
		]);
	});
}

const span_columns = `conversation_id, span_key, conversation_kind,
	step_resume, step_position, seq, turn_index, kind,
	to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS started_at,
	duration_ms, model, response_model,
	input_tokens::float, output_tokens::float, cache_read_tokens::float,
	cache_write_tokens::float, cost_usd::float, stop_reason, tool_name,
	tool_call_id, parent_tool_call_id, turn_key, is_error, error_text,
	exit_code, input_summary, output_summary`;

/** The most spans one run's trace shows. */
const run_span_limit = 10_000;

/** A run's spans, oldest first. */
export function list_run_spans(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunSpan>(
			`SELECT ${span_columns} FROM run_spans
			 WHERE run_id = $1
			 ORDER BY started_at, conversation_id, seq, span_key
			 LIMIT $2`,
			[run_id, run_span_limit],
		);

		return rows;
	});
}

/**
 * Sandbox running time from the audit log's sandbox events, one row
 * per sandbox, with the CPUs and memory its events recorded: each
 * stretch from `sandbox.created` or `sandbox.started` to the next
 * `sandbox.stopped` or `sandbox.deleted`. One run, or every run since
 * a time.
 */
async function sandbox_usage(
	client: Queryable,
	filter: { run_id: string } | { since: Date },
) {
	const { rows } = await client.query<SandboxUsage>(
		`WITH marks AS (
		   SELECT s.entity_id AS sandbox, r.entity_id AS run_id,
		          e.action, e.at, e.data,
		          lead(e.at) OVER (
		            PARTITION BY s.entity_id ORDER BY e.at, e.id) AS next_at
		   FROM audit_events e
		   JOIN audit_event_entities s
		     ON s.event_id = e.id AND s.entity_type = 'sandbox'
		   JOIN audit_event_entities r
		     ON r.event_id = e.id AND r.entity_type = 'run'
		   WHERE e.action LIKE 'sandbox.%'
		     AND ($1::text IS NULL OR r.entity_id = $1)
		     AND ($2::timestamptz IS NULL OR e.at >= $2)
		 )
		 SELECT max(run_id) AS run_id, max(data->>'adapter') AS adapter,
		        max((data->>'cpus')::float) AS cpus,
		        max((data->>'memory_mb')::float) AS memory_mb,
		        coalesce(sum(extract(epoch FROM
		          coalesce(next_at, now()) - at)) FILTER (
		            WHERE action IN ('sandbox.created', 'sandbox.started')
		          ), 0)::float AS seconds
		 FROM marks
		 GROUP BY sandbox`,
		'run_id' in filter ? [filter.run_id, null] : [null, filter.since],
	);

	return rows;
}

/** Calls per service and run, from `service.called` events. */
async function service_calls(
	client: Queryable,
	filter: { run_id: string } | { since: Date },
) {
	const { rows } = await client.query<ServiceCalls>(
		`SELECT r.entity_id AS run_id,
		        coalesce(e.data->>'service', e.data->>'adapter', 'unknown') AS service,
		        count(*)::int AS calls
		 FROM audit_events e
		 JOIN audit_event_entities r
		   ON r.event_id = e.id AND r.entity_type = 'run'
		 WHERE e.action = 'service.called'
		   AND ($1::text IS NULL OR r.entity_id = $1)
		   AND ($2::timestamptz IS NULL OR e.at >= $2)
		 GROUP BY r.entity_id, 2
		 ORDER BY 2`,
		'run_id' in filter ? [filter.run_id, null] : [null, filter.since],
	);

	return rows;
}

/** A run's sandbox time and service calls, from its audit events. */
export function read_run_meters(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => ({
		sandboxes: await sandbox_usage(client, { run_id }),
		services: await service_calls(client, { run_id }),
	}));
}

/** The run's model total from `run_usage`, the authoritative figure. */
export function read_run_usage_total(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			cost: number;
			tokens: number;
		}>(
			`SELECT coalesce(sum(cost), 0)::float AS cost,
			        coalesce(sum(input_tokens + output_tokens), 0)::float AS tokens
			 FROM run_usage WHERE run_id = $1`,
			[run_id],
		);

		return rows[0] ?? { cost: 0, tokens: 0 };
	});
}

// Aggregates, as my-pi's pi-observability stats (src/stats.ts) over
// its events table, here over run_spans. Percentiles are nearest-rank,
// as there: percentile_disc.

const aggregate_columns = `
	count(*) FILTER (WHERE s.kind = 'turn')::int AS turns,
	count(*) FILTER (WHERE s.kind = 'tool')::int AS tool_calls,
	count(*) FILTER (WHERE s.kind = 'tool' AND s.is_error)::int AS tool_errors,
	coalesce(sum(s.input_tokens), 0)::float AS input_tokens,
	coalesce(sum(s.output_tokens), 0)::float AS output_tokens,
	coalesce(sum(s.cache_read_tokens), 0)::float AS cache_read_tokens,
	coalesce(sum(s.cache_write_tokens), 0)::float AS cache_write_tokens,
	coalesce(sum(s.cost_usd), 0)::float AS cost_usd`;

/** Totals since a time, with model latency percentiles. */
export function read_stats_totals(
	db: Db,
	tenant_id: string,
	since: Date,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<StatsTotals>(
			`SELECT count(DISTINCT s.run_id)::int AS runs, ${aggregate_columns},
			        percentile_disc(0.5) WITHIN GROUP (ORDER BY s.duration_ms)
			          FILTER (WHERE s.kind = 'turn')::float AS provider_p50_ms,
			        percentile_disc(0.95) WITHIN GROUP (ORDER BY s.duration_ms)
			          FILTER (WHERE s.kind = 'turn')::float AS provider_p95_ms
			 FROM run_spans s WHERE s.started_at >= $1`,
			[since],
		);

		return rows[0]!;
	});
}

/** Per day in `time_zone` (checked by the caller), days with activity only. */
export function read_daily_stats(
	db: Db,
	tenant_id: string,
	since: Date,
	time_zone: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<DailyStats>(
			`SELECT to_char((s.started_at AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS day,
			        count(DISTINCT s.run_id)::int AS runs, ${aggregate_columns}
			 FROM run_spans s WHERE s.started_at >= $1
			 GROUP BY 1 ORDER BY 1`,
			[since, time_zone],
		);

		return rows;
	});
}

/** Per tool, most total time first. */
export function read_tool_stats(
	db: Db,
	tenant_id: string,
	since: Date,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<ToolStats>(
			`SELECT coalesce(s.tool_name, 'unknown tool') AS name,
			        count(*)::int AS calls,
			        count(*) FILTER (WHERE s.is_error)::int AS errors,
			        coalesce(sum(s.duration_ms), 0)::float AS total_ms,
			        coalesce(percentile_disc(0.5) WITHIN GROUP (ORDER BY s.duration_ms), 0)::float AS p50_ms,
			        coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY s.duration_ms), 0)::float AS p95_ms,
			        coalesce(max(s.duration_ms), 0)::float AS max_ms
			 FROM run_spans s
			 WHERE s.kind = 'tool' AND s.started_at >= $1
			 GROUP BY 1
			 ORDER BY total_ms DESC, name`,
			[since],
		);

		return rows;
	});
}

/** Runs with spans since a time, most recently active first. */
export function read_run_stats(
	db: Db,
	tenant_id: string,
	since: Date,
	limit: number,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunStats>(
			`SELECT r.id AS run_id, r.instructions, w.name AS workflow_name,
			        a.name AS agent_name, r.model_id AS model, r.status,
			        to_char(max(s.started_at + make_interval(secs => coalesce(s.duration_ms, 0) / 1000.0))
			          AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS last_ts,
			        count(*) FILTER (WHERE s.kind = 'turn')::int AS turns,
			        count(*) FILTER (WHERE s.kind = 'tool')::int AS tool_calls,
			        count(*) FILTER (WHERE s.kind = 'tool' AND s.is_error)::int AS tool_errors,
			        coalesce(sum(s.input_tokens), 0)::float AS input_tokens,
			        coalesce(sum(s.output_tokens), 0)::float AS output_tokens,
			        coalesce(sum(s.cache_read_tokens), 0)::float AS cache_read_tokens,
			        coalesce(sum(s.cost_usd), 0)::float AS cost_usd
			 FROM run_spans s
			 JOIN runs r ON r.id = s.run_id
			 LEFT JOIN workflows w ON w.id = r.workflow_id
			 LEFT JOIN agents a ON a.id = r.agent_id
			 WHERE s.started_at >= $1
			 GROUP BY r.id, w.name, a.name
			 ORDER BY max(s.started_at) DESC
			 LIMIT $2`,
			[since, Math.min(Math.max(limit, 1), 500)],
		);

		return rows;
	});
}

/**
 * Failed tool calls and model calls since a time, newest first, each
 * with the trace span to open.
 */
export function read_failures(
	db: Db,
	tenant_id: string,
	since: Date,
	limit: number,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<FailureRow>(
			`SELECT CASE WHEN s.kind = 'turn' THEN 'model' ELSE 'tool' END AS kind,
			        s.run_id, r.instructions, w.name AS workflow_name,
			        a.name AS agent_name,
			        to_char(s.started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ts,
			        coalesce(s.tool_name, s.model, 'unknown') AS name,
			        s.conversation_id || '/' ||
			          CASE WHEN s.kind = 'turn' THEN 'model:' ELSE '' END ||
			          s.span_key AS span_id,
			        s.error_text, s.exit_code, s.duration_ms
			 FROM run_spans s
			 JOIN runs r ON r.id = s.run_id
			 LEFT JOIN workflows w ON w.id = r.workflow_id
			 LEFT JOIN agents a ON a.id = r.agent_id
			 WHERE s.started_at >= $1
			   AND ((s.kind = 'tool' AND s.is_error)
			     OR (s.kind = 'turn' AND s.stop_reason = 'error'))
			 ORDER BY s.started_at DESC
			 LIMIT $2`,
			[since, Math.min(Math.max(limit, 1), 200)],
		);

		return rows;
	});
}

/** One run's model spend, split by the agent each step ran as. */
export type RunSpend = {
	readonly run_id: string;
	/** The step's agent, else the run's or its factory member's. */
	readonly agent_id: string | null;
	readonly agent_name: string | null;
	/** The run's own single agent, when it has one. */
	readonly run_agent_id: string | null;
	readonly workflow_id: string | null;
	readonly workflow_name: string | null;
	readonly factory_id: string | null;
	readonly factory_name: string | null;
	readonly model_cost: number;
	readonly turns: number;
};

/**
 * What the tenant's work since a time is made of, for roll-ups per
 * agent, workflow and factory: model spend per run and agent, and each
 * run's sandbox time and service calls.
 */
export function read_spend(db: Db, tenant_id: string, since: Date) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunSpend>(
			`WITH spent AS (
			   SELECT s.run_id,
			          coalesce(r.workflow->'steps'->(s.step_position)->'agent'->>'id',
			            ft.agent_id::text, r.agent_id::text) AS agent_id,
			          sum(s.cost_usd)::float AS model_cost,
			          count(*) FILTER (WHERE s.kind = 'turn')::int AS turns
			   FROM run_spans s
			   JOIN runs r ON r.id = s.run_id
			   LEFT JOIN factory_turns ft ON ft.run_id = r.id
			   WHERE s.started_at >= $1
			   GROUP BY 1, 2
			 )
			 SELECT p.run_id, p.agent_id, ag.name AS agent_name,
			        coalesce(ft.agent_id::text, r.agent_id::text) AS run_agent_id,
			        r.workflow_id::text AS workflow_id, w.name AS workflow_name,
			        ft.factory_id::text AS factory_id, f.name AS factory_name,
			        p.model_cost, p.turns
			 FROM spent p
			 JOIN runs r ON r.id = p.run_id
			 LEFT JOIN factory_turns ft ON ft.run_id = r.id
			 LEFT JOIN agents ag ON ag.id::text = p.agent_id
			 LEFT JOIN workflows w ON w.id = r.workflow_id
			 LEFT JOIN factories f ON f.id = ft.factory_id`,
			[since],
		);

		return {
			runs: rows,
			sandboxes: await sandbox_usage(client, { since }),
			services: await service_calls(client, { since }),
		};
	});
}

const is_adapter = (name: string): name is SandboxAdapterName =>
	sandbox_adapter_names.some((adapter) => adapter === name);

/** The instance's price list. */
export async function read_prices(db: Db): Promise<PriceList> {
	const { rows } = await db.query<{
		kind: 'sandbox' | 'service';
		key: string;
		cpu_second: number | null;
		gib_second: number | null;
		per_call: number | null;
	}>(
		`SELECT kind, key, cpu_second::float, gib_second::float, per_call::float
		 FROM instance_prices ORDER BY kind, key`,
	);

	return {
		sandboxes: rows.flatMap((row) =>
			row.kind === 'sandbox' && is_adapter(row.key)
				? [
						{
							adapter: row.key,
							cpu_second: row.cpu_second,
							gib_second: row.gib_second,
						},
					]
				: [],
		),
		services: rows.flatMap((row) =>
			row.kind === 'service' && row.per_call !== null
				? [{ service: row.key, per_call: row.per_call }]
				: [],
		),
	};
}

/**
 * Replaces the instance's price list. The caller has checked that the
 * user is an instance admin.
 */
export async function write_prices(db: Db, prices: PriceList) {
	await db.query('SELECT set_instance_prices($1)', [
		JSON.stringify([
			...prices.sandboxes.map((price) => ({
				kind: 'sandbox',
				key: price.adapter,
				cpu_second: price.cpu_second,
				gib_second: price.gib_second,
				per_call: null,
			})),
			...prices.services.map((price) => ({
				kind: 'service',
				key: price.service,
				cpu_second: null,
				gib_second: null,
				per_call: price.per_call,
			})),
		]),
	]);
}
