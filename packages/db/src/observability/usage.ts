import type { RunUsage, UsageOverview } from '@werkerai/domain';
import type { Db } from '../client/client.ts';

/**
 * Sets what a run's session has spent so far, per model. The worker
 * passes the session's whole total each time, so a row is replaced,
 * not added to. Calls made outside the session are kept apart
 * (`add_run_usage`) and never replaced here.
 */
export function save_run_usage(
	db: Db,
	workspace_id: string,
	run_id: string,
	usage: readonly RunUsage[],
) {
	return write_usage(db, workspace_id, run_id, usage, 'session');
}

/**
 * Adds a call made for the run outside its session (the read-along
 * check, a decide step, the outcome label) to what the run has spent.
 */
export function add_run_usage(
	db: Db,
	workspace_id: string,
	run_id: string,
	usage: readonly RunUsage[],
) {
	return write_usage(db, workspace_id, run_id, usage, 'outside');
}

/** A `session` row is replaced; an `outside` row is added to. */
const usage_upsert = {
	session: `SET input_tokens = EXCLUDED.input_tokens,
	     output_tokens = EXCLUDED.output_tokens,
	     cache_read_tokens = EXCLUDED.cache_read_tokens,
	     cache_write_tokens = EXCLUDED.cache_write_tokens,
	     cost = EXCLUDED.cost, updated_at = now()`,
	outside: `SET input_tokens = run_usage.input_tokens + EXCLUDED.input_tokens,
	     output_tokens = run_usage.output_tokens + EXCLUDED.output_tokens,
	     cache_read_tokens = run_usage.cache_read_tokens + EXCLUDED.cache_read_tokens,
	     cache_write_tokens = run_usage.cache_write_tokens + EXCLUDED.cache_write_tokens,
	     cost = run_usage.cost + EXCLUDED.cost, updated_at = now()`,
} as const;

function write_usage(
	db: Db,
	workspace_id: string,
	run_id: string,
	usage: readonly RunUsage[],
	source: keyof typeof usage_upsert,
) {
	if (!usage.length) return Promise.resolve();

	return db.with_workspace(workspace_id, async (client) => {
		for (const row of usage) {
			await client.query(
				`INSERT INTO observability.run_usage
				   (run_id, model, source, workspace_id, input_tokens,
				    output_tokens, cache_read_tokens, cache_write_tokens, cost)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
				 ON CONFLICT (run_id, model, source) DO UPDATE
				 ${usage_upsert[source]}`,
				[
					run_id,
					row.model,
					source,
					workspace_id,
					row.input_tokens,
					row.output_tokens,
					row.cache_read_tokens,
					row.cache_write_tokens,
					row.cost,
				],
			);
		}
	});
}

/** What one run spent, per model: its session and outside calls. */
export function list_run_usage(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RunUsage>(
			`SELECT model, sum(input_tokens)::float AS input_tokens,
			        sum(output_tokens)::float AS output_tokens,
			        sum(cache_read_tokens)::float AS cache_read_tokens,
			        sum(cache_write_tokens)::float AS cache_write_tokens,
			        sum(cost)::float AS cost
			 FROM observability.run_usage WHERE run_id = $1
			 GROUP BY model ORDER BY model`,
			[run_id],
		);

		return rows;
	});
}

/**
 * A workspace's spend for the last 30 days in `time_zone` (an IANA name,
 * checked by the caller): per day, per model, and the runs that spent
 * most. A run's spend counts on the day it was queued.
 */
export function read_usage_overview(
	db: Db,
	workspace_id: string,
	time_zone: string,
): Promise<UsageOverview> {
	return db.with_workspace(workspace_id, async (client) => {
		const days = await client.query<UsageOverview['days'][number]>(
			`WITH days AS (
			   SELECT generate_series(
			     (now() AT TIME ZONE $1)::date - 29,
			     (now() AT TIME ZONE $1)::date,
			     interval '1 day'
			   )::date AS day
			 ), spent AS (
			   SELECT (r.queued_at AT TIME ZONE $1)::date AS day,
			          u.input_tokens, u.output_tokens, u.cost, r.id
			   FROM observability.run_usage u JOIN runs r ON r.id = u.run_id
			   -- The first day's start in the time zone, so only these
			   -- 30 days' runs are read.
			   WHERE r.queued_at >= ((now() AT TIME ZONE $1)::date - 29)
			                        AT TIME ZONE $1
			 )
			 SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
			        coalesce(sum(s.input_tokens), 0)::float AS input_tokens,
			        coalesce(sum(s.output_tokens), 0)::float AS output_tokens,
			        coalesce(sum(s.cost), 0)::float AS cost,
			        count(DISTINCT s.id)::int AS runs
			 FROM days d LEFT JOIN spent s ON s.day = d.day
			 GROUP BY d.day ORDER BY d.day`,
			[time_zone],
		);

		const day_costs = await client.query<
			UsageOverview['day_costs'][number]
		>(
			`SELECT to_char((r.queued_at AT TIME ZONE $1)::date, 'YYYY-MM-DD') AS date,
			        u.model, sum(u.cost)::float AS cost
			 FROM observability.run_usage u JOIN runs r ON r.id = u.run_id
			 WHERE r.queued_at >= ((now() AT TIME ZONE $1)::date - 29)
			                      AT TIME ZONE $1
			 GROUP BY 1, u.model HAVING sum(u.cost) > 0
			 ORDER BY 1, u.model`,
			[time_zone],
		);

		const models = await client.query<
			UsageOverview['models'][number]
		>(
			`SELECT u.model, count(DISTINCT u.run_id)::int AS runs,
			        sum(u.input_tokens)::float AS input_tokens,
			        sum(u.output_tokens)::float AS output_tokens,
			        sum(u.cache_read_tokens)::float AS cache_read_tokens,
			        sum(u.cost)::float AS cost
			 FROM observability.run_usage u JOIN runs r ON r.id = u.run_id
			 WHERE r.queued_at >= now() - interval '30 days'
			 GROUP BY u.model ORDER BY sum(u.cost) DESC, sum(u.input_tokens) DESC`,
		);

		const runs = await client.query<UsageOverview['runs'][number]>(
			`SELECT r.id, r.instructions, r.status, r.queued_at::text,
			        coalesce(w.name, a.name) AS name,
			        sum(u.input_tokens)::float AS input_tokens,
			        sum(u.output_tokens)::float AS output_tokens,
			        sum(u.cost)::float AS cost
			 FROM observability.run_usage u JOIN runs r ON r.id = u.run_id
			 LEFT JOIN workflows w ON w.id = r.workflow_id
			 LEFT JOIN agents a ON a.id = r.agent_id
			 WHERE r.queued_at >= now() - interval '30 days'
			 GROUP BY r.id, w.name, a.name
			 ORDER BY sum(u.cost) DESC,
			          sum(u.input_tokens + u.output_tokens) DESC
			 LIMIT 10`,
		);

		return {
			days: days.rows,
			day_costs: day_costs.rows,
			models: models.rows,
			runs: runs.rows,
		};
	});
}
