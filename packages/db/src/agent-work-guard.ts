import type { Queryable } from './client.ts';

/** Call after locking the agent row, before changing member configuration. */
export async function guard_factory_member_work(
	client: Queryable,
	agent_id: string,
) {
	const active = await client.query(
		`SELECT 1 WHERE EXISTS (SELECT 1 FROM factory_members WHERE agent_id = $1)
		 AND EXISTS (
			SELECT 1 FROM runs WHERE agent_id = $1 AND status IN ('queued', 'running', 'needs_input')
			UNION ALL SELECT 1 FROM factory_delegations d JOIN runs r ON r.id = d.lead_run_id
			WHERE d.target_agent_id = $1 AND d.specialist_run_id IS NULL
			AND r.status IN ('queued', 'running', 'needs_input')
			AND (d.pause_committed OR (d.lead_attempt = r.attempts AND (r.status <> 'running' OR r.lease_until > clock_timestamp())))
			UNION ALL SELECT 1 FROM factory_delegations d JOIN runs lead ON lead.id = d.lead_run_id
			JOIN runs specialist ON specialist.id = d.specialist_run_id
			WHERE lead.agent_id = $1 AND d.followup_run_id IS NULL AND specialist.status IN ('queued', 'running', 'needs_input')
		 )`,
		[agent_id],
	);

	if (active.rowCount)
		throw new TypeError('This agent already has active work.');
}
