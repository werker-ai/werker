import type { Queryable } from './client.ts';

/**
 * Refuses a change to a factory member while its team has turns queued,
 * running or waiting, so a turn never starts on a half-changed member.
 * Dispatch takes the same factory lock before queueing turns.
 */
export async function guard_factory_member_work(
	client: Queryable,
	agent_id: string,
) {
	await client.query(
		`SELECT f.id FROM factories f JOIN factory_members m ON m.factory_id = f.id
		 WHERE m.agent_id = $1 ORDER BY f.id FOR UPDATE OF f`,
		[agent_id],
	);

	const active = await client.query(
		`SELECT 1 FROM factory_members m
		 JOIN factory_turns t ON t.factory_id = m.factory_id
		 JOIN runs r ON r.id = t.run_id
		 WHERE m.agent_id = $1 AND r.status IN ('queued', 'running', 'needs_input') LIMIT 1`,
		[agent_id],
	);

	if (active.rowCount)
		throw new TypeError(
			'This team has work in progress. Try again when it has finished.',
		);
}
