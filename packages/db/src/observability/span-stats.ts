import type {
	DailyStats,
	StatsTotals,
	ToolStats,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';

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
	workspace_id: string,
	since: Date,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<StatsTotals>(
			`SELECT count(DISTINCT s.run_id)::int AS runs, ${aggregate_columns},
			        percentile_disc(0.5) WITHIN GROUP (ORDER BY s.duration_ms)
			          FILTER (WHERE s.kind = 'turn')::float AS provider_p50_ms,
			        percentile_disc(0.95) WITHIN GROUP (ORDER BY s.duration_ms)
			          FILTER (WHERE s.kind = 'turn')::float AS provider_p95_ms
			 FROM observability.run_spans s WHERE s.started_at >= $1`,
			[since],
		);

		return rows[0]!;
	});
}

/** Per day in `time_zone` (checked by the caller), days with activity only. */
export function read_daily_stats(
	db: Db,
	workspace_id: string,
	since: Date,
	time_zone: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<DailyStats>(
			`SELECT to_char((s.started_at AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS day,
			        count(DISTINCT s.run_id)::int AS runs, ${aggregate_columns}
			 FROM observability.run_spans s WHERE s.started_at >= $1
			 GROUP BY 1 ORDER BY 1`,
			[since, time_zone],
		);

		return rows;
	});
}

/** Per tool, most total time first. */
export function read_tool_stats(
	db: Db,
	workspace_id: string,
	since: Date,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ToolStats>(
			`SELECT coalesce(s.tool_name, 'unknown tool') AS name,
			        count(*)::int AS calls,
			        count(*) FILTER (WHERE s.is_error)::int AS errors,
			        coalesce(sum(s.duration_ms), 0)::float AS total_ms,
			        coalesce(percentile_disc(0.5) WITHIN GROUP (ORDER BY s.duration_ms), 0)::float AS p50_ms,
			        coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY s.duration_ms), 0)::float AS p95_ms,
			        coalesce(max(s.duration_ms), 0)::float AS max_ms
			 FROM observability.run_spans s
			 WHERE s.kind = 'tool' AND s.started_at >= $1
			 GROUP BY 1
			 ORDER BY total_ms DESC, name`,
			[since],
		);

		return rows;
	});
}
