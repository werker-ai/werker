import type { RunInterventions } from '@werkerai/domain';
import type { Db, Queryable } from './client.ts';

/** A run's interventions, with the run they belong to. */
export type RunInterventionRow = RunInterventions & {
	readonly run_id: string;
};

/**
 * Times a person stepped in on a run, from the audit log. Only events
 * a signed-in person caused (`source = 'user'`) count, so a schedule,
 * a script or an eval answering or stopping a run does not:
 *
 * - `answers`: `run.answered` events about the run. One per question
 *   answered, creation's details and setup stops included.
 * - `stops`: `run.cancelled` events about the run.
 * - `reruns`: `run.queued` events for a new run that say they run
 *   this one again (`data.rerun_of`) after it failed
 *   (`data.rerun_status`). They count for the run that failed, not
 *   the new one.
 *
 * One run, or every run with such an event since a time. Runs with
 * none have no row.
 */
export async function interventions(
	client: Queryable,
	filter: { run_id: string } | { since: Date },
) {
	const { rows } = await client.query<RunInterventionRow>(
		`SELECT x.entity_id AS run_id,
		        count(*) FILTER (WHERE e.action = 'run.answered'
		          AND x.entity_role = 'primary')::int AS answers,
		        count(*) FILTER (WHERE e.action = 'run.cancelled'
		          AND x.entity_role = 'primary')::int AS stops,
		        count(*) FILTER (WHERE e.action = 'run.queued'
		          AND e.data->>'rerun_of' = x.entity_id
		          AND e.data->>'rerun_status' = 'failed')::int AS reruns
		 FROM audit_events e
		 JOIN audit_event_entities x
		   ON x.event_id = e.id AND x.entity_type = 'run'
		 WHERE e.source = 'user'
		   AND e.action IN ('run.answered', 'run.cancelled', 'run.queued')
		   AND ($1::text IS NULL OR x.entity_id = $1)
		   AND ($2::timestamptz IS NULL OR e.at >= $2)
		 GROUP BY x.entity_id
		 HAVING count(*) FILTER (WHERE e.action <> 'run.queued'
		          AND x.entity_role = 'primary') > 0
		     OR count(*) FILTER (WHERE e.action = 'run.queued'
		          AND e.data->>'rerun_of' = x.entity_id
		          AND e.data->>'rerun_status' = 'failed') > 0
		 ORDER BY x.entity_id`,
		'run_id' in filter ? [filter.run_id, null] : [null, filter.since],
	);

	return rows;
}

/** Times a person stepped in on one run; zeros when nobody did. */
export function read_run_interventions(
	db: Db,
	tenant_id: string,
	run_id: string,
): Promise<RunInterventions> {
	return db.with_tenant(tenant_id, async (client) => {
		const [row] = await interventions(client, { run_id });

		return {
			answers: row?.answers ?? 0,
			stops: row?.stops ?? 0,
			reruns: row?.reruns ?? 0,
		};
	});
}
