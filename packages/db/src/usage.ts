import type { RunUsage, UsageOverview } from '@werkerai/domain';
import type { Db } from './client.ts';

/**
 * Sets what a run has spent so far, per model. The worker passes the
 * run's whole total each time, so a row is replaced, not added to.
 */
export function save_run_usage(
	db: Db,
	tenant_id: string,
	run_id: string,
	usage: readonly RunUsage[],
) {
	if (!usage.length) return Promise.resolve();

	return db.with_tenant(tenant_id, async (client) => {
		for (const row of usage) {
			await client.query(
				`INSERT INTO run_usage
				   (run_id, model, tenant_id, input_tokens, output_tokens,
				    cache_read_tokens, cache_write_tokens, cost)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
				 ON CONFLICT (run_id, model) DO UPDATE
				 SET input_tokens = EXCLUDED.input_tokens,
				     output_tokens = EXCLUDED.output_tokens,
				     cache_read_tokens = EXCLUDED.cache_read_tokens,
				     cache_write_tokens = EXCLUDED.cache_write_tokens,
				     cost = EXCLUDED.cost, updated_at = now()`,
				[
					run_id,
					row.model,
					tenant_id,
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

/** What one run spent, per model. */
export function list_run_usage(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunUsage>(
			`SELECT model, input_tokens::float, output_tokens::float,
			        cache_read_tokens::float, cache_write_tokens::float,
			        cost::float
			 FROM run_usage WHERE run_id = $1 ORDER BY model`,
			[run_id],
		);

		return rows;
	});
}

/**
 * A tenant's spend for the last 30 days in `time_zone` (an IANA name,
 * checked by the caller): per day, per model, and the runs that spent
 * most. A run's spend counts on the day it was queued.
 */
export function read_usage_overview(
	db: Db,
	tenant_id: string,
	time_zone: string,
): Promise<UsageOverview> {
	return db.with_tenant(tenant_id, async (client) => {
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
			   FROM run_usage u JOIN runs r ON r.id = u.run_id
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

		const models = await client.query<
			UsageOverview['models'][number]
		>(
			`SELECT u.model, count(DISTINCT u.run_id)::int AS runs,
			        sum(u.input_tokens)::float AS input_tokens,
			        sum(u.output_tokens)::float AS output_tokens,
			        sum(u.cache_read_tokens)::float AS cache_read_tokens,
			        sum(u.cost)::float AS cost
			 FROM run_usage u JOIN runs r ON r.id = u.run_id
			 WHERE r.queued_at >= now() - interval '30 days'
			 GROUP BY u.model ORDER BY sum(u.cost) DESC, sum(u.input_tokens) DESC`,
		);

		const runs = await client.query<UsageOverview['runs'][number]>(
			`SELECT r.id, r.instructions, r.status, r.queued_at::text,
			        coalesce(w.name, a.name) AS name,
			        sum(u.input_tokens)::float AS input_tokens,
			        sum(u.output_tokens)::float AS output_tokens,
			        sum(u.cost)::float AS cost
			 FROM run_usage u JOIN runs r ON r.id = u.run_id
			 LEFT JOIN workflows w ON w.id = r.workflow_id
			 LEFT JOIN agents a ON a.id = r.agent_id
			 WHERE r.queued_at >= now() - interval '30 days'
			 GROUP BY r.id, w.name, a.name
			 ORDER BY sum(u.cost) DESC,
			          sum(u.input_tokens + u.output_tokens) DESC
			 LIMIT 10`,
		);

		return { days: days.rows, models: models.rows, runs: runs.rows };
	});
}
