import type { Queryable } from './client.ts';

const active = `('queued', 'running', 'needs_input')`;

/** Whether the factory with this SQL ID is being set up from its brief. */
const team_setup_under_way = (factory_id: string) =>
	`EXISTS (SELECT 1 FROM factory_team_setups s JOIN runs r ON r.id = s.run_id
	         WHERE s.factory_id = ${factory_id} AND s.applied_at IS NULL
	         AND r.status IN ${active})`;

function refuse(): never {
	throw new TypeError(
		'This team has work in progress. Try again when it has finished.',
	);
}

/**
 * Refuses a change to a factory while its team is being set up from
 * its brief, so the setup is not written over the change. The caller
 * holds the factory's row lock, as setup does before it is queued.
 */
export async function guard_factory_team_setup(
	client: Queryable,
	factory_id: string,
) {
	const { rows } = await client.query<{ under_way: boolean }>(
		`SELECT ${team_setup_under_way('$1::uuid')} AS under_way`,
		[factory_id],
	);

	if (rows[0]?.under_way) refuse();
}

/**
 * Refuses a change to a factory member while its team has turns queued,
 * running or waiting, or is being set up from its brief, so a turn
 * never starts on a half-changed member and a setup is not written
 * over an edit. Dispatch and setup take the same factory lock first.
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

	const working = await client.query(
		`SELECT 1 FROM factory_members m
		 WHERE m.agent_id = $1 AND (
		   EXISTS (SELECT 1 FROM factory_turns t JOIN runs r ON r.id = t.run_id
		           WHERE t.factory_id = m.factory_id
		           AND r.status IN ${active})
		   OR ${team_setup_under_way('m.factory_id')}
		 ) LIMIT 1`,
		[agent_id],
	);

	if (working.rowCount) refuse();
}

/**
 * Refuses a change to a factory's teams while it has turns queued,
 * running or waiting, or is being set up from its brief, as a member
 * edit is refused. The caller holds the factory's row lock.
 */
export async function guard_factory_work(
	client: Queryable,
	factory_id: string,
) {
	const working = await client.query(
		`SELECT 1 WHERE EXISTS (
		   SELECT 1 FROM factory_turns t JOIN runs r ON r.id = t.run_id
		   WHERE t.factory_id = $1::uuid AND r.status IN ${active})
		 OR ${team_setup_under_way('$1::uuid')}`,
		[factory_id],
	);

	if (working.rowCount) refuse();
}
