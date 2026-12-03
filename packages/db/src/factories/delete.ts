import type { Db, Queryable } from '../client/client.ts';
import { active_statuses as active } from '../statuses.ts';

/** The caller holds the factory row lock, as dispatch and team changes do. */
export async function guard_factory_retirement(
	client: Queryable,
	factory_id: string,
) {
	const working = await client.query<{
		turns: boolean;
		changes: boolean;
	}>(
		`SELECT EXISTS (SELECT 1 FROM factory_turns t JOIN runs r ON r.id = t.run_id
		                WHERE t.factory_id = $1 AND r.status IN ${active}) AS turns,
		        EXISTS (SELECT 1 FROM starter_changes c JOIN runs r ON r.id = c.run_id
		                WHERE c.factory_id = $1 AND r.status IN ${active}) AS changes`,
		[factory_id],
	);

	if (working.rows[0]?.turns)
		throw new TypeError(
			'This factory has work in progress. Stop it or let it finish, then try again.',
		);

	if (working.rows[0]?.changes)
		throw new TypeError(
			'A change to this team is being worked on. Let it finish, then try again.',
		);
}

/**
 * Deletes a factory for good, in one transaction, once the person has
 * confirmed it. Refused while any of its turns, or a change to its
 * team, is queued, running or waiting.
 *
 * What goes and what stays, by foreign key:
 *
 * - With the factory: its teams, members, rooms, their messages,
 *   participants, turns and asks, and its changes by asking
 *   (`ON DELETE CASCADE`).
 * - Its members' own agents are deleted after it, with their equipment
 *   and schedules; an agent a saved workflow's step uses is kept (that
 *   step's `ON DELETE RESTRICT`).
 * - Stays: every run (a turn's run loses its agent, `runs.agent_id`
 *   `SET NULL`), `run_usage` and `run_totals` (no foreign key to the
 *   factory, on purpose), versions and audit events (no foreign key),
 *   and its project, with `projects.factory_id` set null.
 *
 * Undefined when there is no such factory.
 */
export function delete_factory(
	db: Db,
	workspace_id: string,
	factory_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		// Dispatch and queueing a change take the same lock.
		const factory = await client.query<{ name: string }>(
			'SELECT name FROM factories WHERE id = $1 FOR UPDATE',
			[factory_id],
		);

		const name = factory.rows[0]?.name;

		if (name === undefined) return undefined;

		await guard_factory_retirement(client, factory_id);

		const members = await client.query<{ agent_id: string }>(
			'SELECT agent_id FROM factory_members WHERE factory_id = $1',
			[factory_id],
		);

		const agent_ids = members.rows.map((row) => row.agent_id);

		// The links between rooms, messages, turns and members are
		// checked at commit, once the cascade has removed all of them.
		await client.query('SET CONSTRAINTS ALL DEFERRED');
		await client.query('DELETE FROM factories WHERE id = $1', [
			factory_id,
		]);

		const agents = await client.query(
			`DELETE FROM agents a WHERE a.id = ANY($1::uuid[])
			 AND NOT EXISTS (SELECT 1 FROM workflow_steps s WHERE s.agent_id = a.id)
			 AND NOT EXISTS (SELECT 1 FROM factory_members m WHERE m.agent_id = a.id)`,
			[agent_ids],
		);

		return { name, agents_deleted: agents.rowCount ?? 0 };
	});
}
