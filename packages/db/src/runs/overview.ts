import type { RunOverview } from '@werkerai/domain';
import type { Db } from '../client/client.ts';
import { working_statuses } from '../statuses.ts';

/**
 * A workspace's runs counted in the database, so the numbers hold however
 * many runs there are: runs queued per day for the last 14 days in
 * `time_zone` (an IANA name, checked by the caller), the last 7 days
 * in summary, and the saved workflows and agents run most recently.
 */
export function read_run_overview(
	db: Db,
	workspace_id: string,
	time_zone: string,
): Promise<RunOverview> {
	return db.with_workspace(workspace_id, async (client) => {
		const days = await client.query<RunOverview['days'][number]>(
			`WITH days AS (
			   SELECT generate_series(
			     (now() AT TIME ZONE $1)::date - 13,
			     (now() AT TIME ZONE $1)::date,
			     interval '1 day'
			   )::date AS day
			 )
			 SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
			        count(*) FILTER (WHERE r.status = 'done')::int AS done,
			        count(*) FILTER (WHERE r.status = 'failed')::int AS failed,
			        count(*) FILTER (WHERE r.status = 'cancelled')::int AS stopped,
			        count(*) FILTER (WHERE r.status = 'needs_input')::int AS waiting,
			        count(*) FILTER (WHERE r.status IN ${working_statuses})::int AS active
			 FROM days d
			 LEFT JOIN runs r ON (r.queued_at AT TIME ZONE $1)::date = d.day
			 GROUP BY d.day ORDER BY d.day`,
			[time_zone],
		);

		const week = await client.query<RunOverview['week']>(
			`SELECT count(*)::int AS runs,
			        count(*) FILTER (WHERE status = 'done')::int AS done,
			        count(*) FILTER (WHERE status = 'failed')::int AS failed,
			        (percentile_cont(0.5) WITHIN GROUP (
			           ORDER BY extract(epoch FROM finished_at - started_at)
			         ) FILTER (
			           WHERE status = 'done' AND started_at IS NOT NULL
			             AND finished_at IS NOT NULL
			         ))::float AS median_seconds
			 FROM runs WHERE queued_at >= now() - interval '7 days'`,
		);

		const saved = await client.query<RunOverview['saved'][number]>(
			`SELECT s.kind, s.id, s.name, s.run_count, s.last_run_id,
			        s.last_run_status, s.last_run_at::text
			 FROM (
			   SELECT 'workflow' AS kind, w.id, w.name, w.updated_at,
			          (SELECT count(*)::int FROM runs r
			           WHERE r.workflow_id = w.id) AS run_count,
			          l.id AS last_run_id, l.status AS last_run_status,
			          l.queued_at AS last_run_at
			   FROM workflows w
			   LEFT JOIN LATERAL (
			     SELECT r.id, r.status, r.queued_at FROM runs r
			     WHERE r.workflow_id = w.id
			     ORDER BY r.queued_at DESC LIMIT 1
			   ) l ON true WHERE w.archived_at IS NULL
			   UNION ALL
			   SELECT 'agent' AS kind, a.id, a.name, a.updated_at,
			          (SELECT count(*)::int FROM runs r
			           WHERE r.agent_id = a.id) AS run_count,
			          l.id AS last_run_id, l.status AS last_run_status,
			          l.queued_at AS last_run_at
			   FROM agents a
			   LEFT JOIN LATERAL (
			     SELECT r.id, r.status, r.queued_at FROM runs r
			     WHERE r.agent_id = a.id
			     ORDER BY r.queued_at DESC LIMIT 1
			   ) l ON true WHERE a.archived_at IS NULL
			 ) s
			 ORDER BY s.last_run_at DESC NULLS LAST, s.updated_at DESC
			 LIMIT 6`,
		);

		return {
			days: days.rows,
			week: week.rows[0]!,
			saved: saved.rows,
		};
	});
}
