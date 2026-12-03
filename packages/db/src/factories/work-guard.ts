import type { Queryable } from '../client/client.ts';
import { team_fit_under_way } from '../starters/changes.ts';
import { active_statuses as active } from '../statuses.ts';

/** Dispatch and member configuration serialise on the factory row. */
export async function lock_active_factory(
	client: Queryable,
	factory_id: string,
) {
	const { rows } = await client.query<{ archived_at: Date | null }>(
		'SELECT archived_at FROM factories WHERE id = $1 FOR UPDATE',
		[factory_id],
	);

	if (rows[0]?.archived_at)
		throw new TypeError('Restore this factory before starting work.');
}

function refuse(): never {
	throw new TypeError(
		'This team has work in progress. Try again when it has finished.',
	);
}

/**
 * Refuses a change to a factory while its team is being fitted to its
 * brief, so the fitted team is not written over the change. The
 * caller holds the factory's row lock, as queueing the fit does.
 */
export async function guard_factory_team_fit(
	client: Queryable,
	factory_id: string,
) {
	const { rows } = await client.query<{ under_way: boolean }>(
		`SELECT ${team_fit_under_way('$1::uuid')} AS under_way`,
		[factory_id],
	);

	if (rows[0]?.under_way) refuse();
}

/**
 * Refuses a change to a factory member while its team has turns queued,
 * running or waiting, or is being fitted to its brief, so a turn never
 * starts on a half-changed member and the fit is not written over an
 * edit. Dispatch and the fit take the same factory lock first.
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
		   OR ${team_fit_under_way('m.factory_id')}
		 ) LIMIT 1`,
		[agent_id],
	);

	if (working.rowCount) refuse();
}

/**
 * Refuses a change to a factory's teams while it has turns queued,
 * running or waiting, or is being fitted to its brief, as a member
 * edit is refused. `applying` is the change being applied, which does
 * not refuse itself. The caller holds the factory's row lock.
 */
export async function guard_factory_work(
	client: Queryable,
	factory_id: string,
	applying: string | null = null,
) {
	const working = await client.query(
		`SELECT 1 WHERE EXISTS (
		   SELECT 1 FROM factory_turns t JOIN runs r ON r.id = t.run_id
		   WHERE t.factory_id = $1::uuid AND r.status IN ${active})
		 OR ${team_fit_under_way('$1::uuid', '$2::uuid')}`,
		[factory_id, applying],
	);

	if (working.rowCount) refuse();
}
