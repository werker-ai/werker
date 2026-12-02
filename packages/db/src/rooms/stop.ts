import type { Db, Queryable } from '../client/client.ts';
import { join_asker, notify_thread } from './factory-rooms.ts';
import { active_statuses } from '../statuses.ts';

/** A turn that `stop_room` stopped, and the room it was in. */
export type StoppedTurn = { run_id: string; thread_id: string };

type Stopped = StoppedTurn & { parent_run_id: string | null };

// Every turn of the room, and every turn those turns set off in the
// rooms they opened.
const exchange = `WITH RECURSIVE exchange AS (
	SELECT run_id FROM factory_turns WHERE thread_id = $1
	UNION
	SELECT c.run_id FROM factory_turns c
	JOIN exchange e ON c.parent_run_id = e.run_id OR c.continues_run_id = e.run_id
)`;

async function stop_turns(client: Queryable, thread_id: string) {
	const { rows } = await client.query<Stopped>(
		`${exchange}
		 UPDATE runs r SET status = 'cancelled', lease_until = NULL,
		        finished_at = now()
		 FROM factory_turns t
		 WHERE t.run_id = r.id AND r.id IN (SELECT run_id FROM exchange)
		 AND r.status IN ${active_statuses}
		 RETURNING r.id AS run_id, t.thread_id, t.parent_run_id`,
		[thread_id],
	);

	return rows;
}

/**
 * Stops the team's work in a room: every turn of it that is queued,
 * running or waiting, and every such turn those set off in rooms they
 * opened. Nobody in the exchange gets a follow-up turn, so it ends
 * here. A member of another room who asked for one of the stopped
 * turns is still told, as when one turn is stopped. Returns the turns
 * stopped; undefined when the factory has no such room.
 */
export function stop_room(
	db: Db,
	workspace_id: string,
	factory_id: string,
	thread_id: string,
): Promise<StoppedTurn[] | undefined> {
	return db.with_workspace(workspace_id, async (client) => {
		const room = await client.query(
			'SELECT 1 FROM factory_threads WHERE id = $2 AND factory_id = $1',
			[factory_id, thread_id],
		);

		if (!room.rowCount) return undefined;

		const stopped = await stop_turns(client, thread_id);

		// Dispatch serialises on the factory row. A turn that finished
		// while the first pass waited may have queued others: with the
		// row held, nothing more is queued, and they are stopped too.
		await client.query(
			'SELECT id FROM factories WHERE id = $1 FOR UPDATE',
			[factory_id],
		);

		for (;;) {
			const more = await stop_turns(client, thread_id);

			if (!more.length) break;

			stopped.push(...more);
		}

		// What the exchange was waiting on is no longer answered.
		await client.query(
			`${exchange}
			 UPDATE factory_asks SET stopped_at = now()
			 WHERE run_id IN (SELECT run_id FROM exchange)
			 AND message_id IS NOT NULL AND followup_run_id IS NULL
			 AND stopped_at IS NULL`,
			[thread_id],
		);

		// An asker outside the exchange carries on without the reply;
		// one inside it has just been stopped and gets nothing.
		const askers = new Set(
			stopped.flatMap((turn) =>
				turn.parent_run_id ? [turn.parent_run_id] : [],
			),
		);

		for (const asker of askers)
			await join_asker(client, workspace_id, asker);

		for (const room_id of new Set([
			thread_id,
			...stopped.map((turn) => turn.thread_id),
		]))
			await notify_thread(client, room_id);

		return stopped.map(({ run_id, thread_id: room_id }) => ({
			run_id,
			thread_id: room_id,
		}));
	});
}
